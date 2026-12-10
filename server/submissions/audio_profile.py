"""Independent activity scan of the archival PCM. Counts are listening cues."""
import json
import argparse
import math
from pathlib import Path
import re
import subprocess
import wave

import webrtcvad


def channel_profile(path, ffmpeg, seconds):
    """Measure each source channel before downmix, using the same stream selection."""
    run = subprocess.run([ffmpeg, '-nostdin', '-hide_banner', '-nostats', '-i', str(path),
                          '-t', str(seconds), '-vn', '-sn', '-dn', '-af', 'astats=reset=0',
                          '-f', 'null', '-'], capture_output=True, encoding='utf-8', errors='replace', check=True)
    channels = []
    channel = None
    fields = {'Peak level dB':'peak_dbfs', 'RMS level dB':'rms_dbfs', 'Peak count':'peak_count'}
    for line in run.stderr.splitlines():
        if 'Parsed_astats' not in line:
            continue
        metric = line.partition('] ')[2]
        if re.fullmatch(r'Channel: \d+', metric):
            channel = {}
            channels.append(channel)
        elif metric == 'Overall':
            channel = None
        elif channel is not None:
            key, _, value = metric.partition(': ')
            if key in fields:
                number = float(value)
                channel[fields[key]] = number if math.isfinite(number) else None
    if not channels or any('rms_dbfs' not in channel for channel in channels):
        raise ValueError('Could not measure source audio channels')
    return {'method':'ffmpeg-astats', 'seconds':seconds, 'channels':channels}


def audio_profile(path):
    detector = webrtcvad.Vad(2)
    counts = []
    with wave.open(str(path), 'rb') as wav:
        if (wav.getframerate(), wav.getnchannels(), wav.getsampwidth()) != (16000, 1, 2):
            raise ValueError('Expected mono 16 kHz PCM16')
        # Each bin represents 500 ms of original time, in frames of 20 ms.
        while data := wav.readframes(8000):
            counts.append(sum(detector.is_speech(data[i:i + 640].ljust(640, b'\x00'), 16000)
                              for i in range(0, len(data), 640)))
    return {'method': 'webrtcvad-2.0.14-mode2', 'voiced_frames_per_half_second': counts}


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('path', type=Path)
    parser.add_argument('--ffmpeg')
    parser.add_argument('--seconds', type=float)
    args = parser.parse_args()
    if args.ffmpeg and not args.seconds:
        parser.error('--seconds is required for source channel measurements')
    print(json.dumps(channel_profile(args.path, args.ffmpeg, args.seconds) if args.ffmpeg else audio_profile(args.path)))
