"""Synthetic PCM only. No downloads, API calls or speech model required."""
import hashlib
import json
from pathlib import Path
import tempfile
import unittest
import wave
from media import split_audio, sha


class MediaTests(unittest.TestCase):
    def test_sample_coverage_and_quiet_cut(self):
        for sample in [b'\0\0', b'\x10\x27']:
            with self.subTest(sample=sample), tempfile.TemporaryDirectory(prefix='hema-audio-test-') as folder:
                job = Path(folder)
                # 601s crosses the 600s chunk limit; final fractional duration retained.
                frames = 601 * 16000 + 123
                raw = sample * frames
                with wave.open(str(job / 'audio.wav'), 'wb') as out:
                    out.setparams((1, 2, 16000, 0, 'NONE', 'not compressed'))
                    out.writeframes(raw)
                (job / 'source.json').write_text(json.dumps({'audio_sha256': sha(job / 'audio.wav')}))
                result = split_audio(job)
                self.assertEqual(len(result['chunks']), 2)
                self.assertEqual(result['chunks'][0]['quiet_boundary'], sample == b'\0\0')
                combined = hashlib.sha256()
                next_frame = 0
                for chunk in result['chunks']:
                    self.assertEqual(chunk['start_frame'], next_frame)
                    self.assertEqual(chunk['offset'], next_frame / 16000)
                    with wave.open(str(job / 'chunks' / chunk['file'])) as audio:
                        combined.update(audio.readframes(audio.getnframes()))
                        self.assertEqual(audio.getnframes(), chunk['end_frame'] - next_frame)
                    self.assertLess((job / 'chunks' / chunk['file']).stat().st_size, 24_000_000)
                    next_frame = chunk['end_frame']
                self.assertEqual(next_frame, frames)
                self.assertEqual(combined.hexdigest(), hashlib.sha256(raw).hexdigest())


if __name__ == '__main__':
    unittest.main()
