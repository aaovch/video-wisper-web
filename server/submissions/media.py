"""Server audio download and lossless chunk preparation. No local speech model."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import wave
from array import array


def write(path, data):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + '.tmp')
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    tmp.replace(path)


def read(path):
    return json.loads(Path(path).read_text(encoding='utf-8-sig'))


def sha(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b''):
            h.update(chunk)
    return h.hexdigest()


def ffmpeg():
    import imageio_ffmpeg
    return imageio_ffmpeg.get_ffmpeg_exe()


def intake(args):
    job = args.job.resolve()
    job.mkdir(parents=True, exist_ok=True)
    manifest = job / 'source.json'
    if manifest.exists():
        old = read(manifest)
        if old['input'] != args.source:
            raise ValueError('Job already belongs to a different source')
        if sha(job / old['media']) != old['media_sha256'] or sha(job / 'audio.wav') != old['audio_sha256']:
            raise ValueError('Cached source hash mismatch')
        print(json.dumps({'ok': True, 'cached': True, 'source': old}, ensure_ascii=False))
        return
    if args.source.startswith(('https://', 'http://')):
        from yt_dlp import YoutubeDL
        from urllib.parse import urlparse
        url = urlparse(args.source)
        if url.scheme != 'https' or url.netloc != 'www.youtube.com' or url.path != '/watch':
            raise ValueError('Only canonical YouTube video URLs are allowed')
        max_duration = int(os.environ.get('HEMA_MAX_VIDEO_MINUTES', '120')) * 60
        def bounded_video(info, *, incomplete=False):
            if info.get('is_live') or info.get('live_status') == 'is_upcoming':
                return 'Live streams are not supported'
            duration = info.get('duration')
            if duration is not None and duration > max_duration:
                return 'Video exceeds duration limit'
            if not incomplete and (not duration or duration <= 0):
                return 'Known duration is required'
        opts = {'format': 'bestaudio/best', 'outtmpl': str(job / 'source.%(ext)s'),
                'noplaylist': True, 'retries': 3, 'fragment_retries': 3,
                'js_runtimes': {'node': {}}, 'overwrites': False,
                # Embedded playback works for embeddable public videos on the VM.
                # Keep the normal clients for videos which prohibit embedding.
                'extractor_args': {'youtube': {'player_client': ['web_embedded', 'default']}},
                'match_filter': bounded_video, 'max_filesize': 250 * 1024 * 1024,
                'socket_timeout': 30, 'allowed_extractors': ['youtube'],
                'quiet': True, 'no_warnings': True}
        with YoutubeDL(opts) as ydl:
            info = ydl.extract_info(args.source, download=True)
            if not info or bounded_video(info) or not info.get('duration'):
                raise ValueError('Video metadata failed intake limits')
            media = Path(ydl.prepare_filename(info))
        meta = {k: info.get(k) for k in ['id', 'title', 'description', 'uploader', 'channel', 'duration', 'webpage_url', 'upload_date']}
    else:
        original = Path(args.source).resolve(strict=True)
        media = job / ('source' + original.suffix.lower())
        if media.exists() and sha(media) != sha(original):
            raise ValueError('Refusing to replace existing source')
        if original != media:
            shutil.copy2(original, media)
        meta = {'title': original.stem, 'original_name': original.name}
    subprocess.run([ffmpeg(), '-nostdin', '-hide_banner', '-loglevel', 'error', '-y',
                    '-i', str(media), '-t', str(int(os.environ.get('HEMA_MAX_VIDEO_MINUTES', '120')) * 60 + 1), '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', str(job / 'audio.wav')], check=True)
    with wave.open(str(job / 'audio.wav')) as wav:
        duration = wav.getnframes() / wav.getframerate()
    if duration > int(os.environ.get('HEMA_MAX_VIDEO_MINUTES', '120')) * 60:
        raise ValueError('Decoded audio exceeds duration limit')
    from audio_profile import channel_profile
    channels = channel_profile(media, ffmpeg(), duration)
    result = {'input': args.source, 'media': media.name, 'media_sha256': sha(media), 'channel_profile': channels,
              'audio_sha256': sha(job / 'audio.wav'), 'duration': duration, 'metadata': meta}
    write(manifest, result)
    print(json.dumps({'ok': True, 'source': result}, ensure_ascii=False))


def split_audio(job):
    """Keep every PCM sample once. Prefer a quiet boundary within the final 30s."""
    source = read(job / 'source.json')
    audio = job / 'audio.wav'
    if sha(audio) != source['audio_sha256']:
        raise ValueError('Audio hash mismatch')
    folder = job / 'chunks'
    folder.mkdir(exist_ok=True)
    chunks = []
    with wave.open(str(audio)) as wav:
        rate, total = wav.getframerate(), wav.getnframes()
        if (rate, wav.getnchannels(), wav.getsampwidth()) != (16000, 1, 2):
            raise ValueError('Expected mono 16kHz PCM16')
        start = 0
        while start < total:
            end = min(start + 600 * rate, total)
            quiet = False
            if end < total:
                # Scan half-second windows backwards. No silence is removed.
                for candidate in range(end - rate // 2, end - 30 * rate, -rate // 2):
                    wav.setpos(candidate)
                    samples = array('h', wav.readframes(rate // 2))
                    if sys.byteorder != 'little':
                        samples.byteswap()
                    if samples and sum(v * v for v in samples) / len(samples) < 100 ** 2:
                        end = candidate + rate // 4
                        quiet = True
                        break
            name = f'{len(chunks):04}.wav'
            path = folder / name
            wav.setpos(start)
            with wave.open(str(path), 'wb') as out:
                out.setparams((1, 2, rate, 0, 'NONE', 'not compressed'))
                out.writeframes(wav.readframes(end - start))
            chunks.append({'file': name, 'start_frame': start, 'end_frame': end,
                           'offset': start / rate, 'duration': (end - start) / rate,
                           'quiet_boundary': quiet or end == total, 'sha256': sha(path)})
            start = end
    from audio_profile import audio_profile
    manifest = {'sample_rate': rate, 'total_frames': total, 'activity': audio_profile(audio),
                'source_audio_sha256': source['audio_sha256'], 'chunks': chunks}
    write(job / 'chunks.json', manifest)
    return manifest


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    sys.stderr.reconfigure(encoding='utf-8')
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source')
    parser.add_argument('--job', type=Path, required=True)
    args = parser.parse_args()
    intake(args)
    split_audio(args.job)

