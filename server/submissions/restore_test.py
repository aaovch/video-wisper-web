import io
from pathlib import Path
import tarfile
import tempfile
import unittest
from restore import restore

JOB = 'a' * 32


class RestoreTests(unittest.TestCase):
    def test_verified_directory_only_and_preserve_previous_failure(self):
        with tempfile.TemporaryDirectory() as temp:
            archive = Path(temp) / 'input.tgz'
            with tarfile.open(archive, 'w:gz') as target:
                for name in ['source.json', 'failure.json', 'openai-transcription/0.json']:
                    item = tarfile.TarInfo(JOB + '/' + name)
                    item.size = 2
                    target.addfile(item, io.BytesIO(b'{}'))
            work = Path(temp) / 'work'
            restore(archive, work, JOB)
            self.assertTrue((work / JOB / 'openai-transcription/0.json').is_file())
            self.assertTrue((work / JOB / 'previous-failure.json').is_file())
            with self.assertRaises(ValueError):
                restore(archive, work, JOB)

    def test_reject_traversal_other_job_and_links_before_writing(self):
        for name, kind in [(JOB+'/../outside', tarfile.REGTYPE),
                           ('other/source.json', tarfile.REGTYPE),
                           (JOB+'/link', tarfile.SYMTYPE),
                           (JOB+'/link', tarfile.LNKTYPE)]:
            with self.subTest(name=name, kind=kind), tempfile.TemporaryDirectory() as temp:
                archive = Path(temp) / 'input.tgz'
                with tarfile.open(archive, 'w:gz') as target:
                    item = tarfile.TarInfo(name)
                    item.type = kind
                    item.linkname = '/etc/passwd' if kind != tarfile.REGTYPE else ''
                    target.addfile(item)
                work = Path(temp) / 'work'
                with self.assertRaises(ValueError):
                    restore(archive, work, JOB)
                self.assertFalse(work.exists())


if __name__ == '__main__':
    unittest.main()
