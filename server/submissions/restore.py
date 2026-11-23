"""Restore a trusted worker artifact without accepting links or path traversal."""
from pathlib import Path, PurePosixPath
import re
import sys
import tarfile


def restore(archive, work, job_id):
    if not re.fullmatch('[a-f0-9]{32}', job_id):
        raise ValueError('Invalid job ID')
    work = Path(work).resolve()
    if (work / job_id).exists():
        raise ValueError('Restore requires an empty job directory')
    with tarfile.open(archive, 'r:gz') as source:
        members = source.getmembers()
        if not members or len(members) > 1000 or sum(m.size for m in members) > 1024 * 1024 * 1024:
            raise ValueError('Artifact exceeds limits')
        for member in members:
            path = PurePosixPath(member.name)
            if (path.is_absolute() or not path.parts or path.parts[0] != job_id or
                    '..' in path.parts or '\\' in member.name or
                    not (member.isfile() or member.isdir()) or member.size < 0):
                raise ValueError('Unsafe artifact entry')
        # Every path and entry type has been checked before writing anything.
        source.extractall(work, members=members)
    failure = work / job_id / 'failure.json'
    if failure.exists():
        failure.rename(work / job_id / 'previous-failure.json')


if __name__ == '__main__':
    restore(*sys.argv[1:])
