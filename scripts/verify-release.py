#!/usr/bin/env python3
"""Independently verify the exact HTML5 upload and write its release manifest."""
import argparse
import hashlib
import io
import json
import os
from pathlib import Path
import re
import stat
import tempfile
import zipfile
import zlib

LIMIT = 8 * 1024 * 1024


def read_bounded(path, limit):
    if path.is_symlink() or not path.is_file():
        raise ValueError(f'Not a regular input file: {path.name}')
    with path.open('rb') as source:
        data = source.read(limit + 1)
    if not data or len(data) > limit:
        raise ValueError(f'Invalid input size: {path.name}')
    return data


def digest(data):
    return hashlib.sha256(data).hexdigest()


def verify(html_path, archive_path, commit, version):
    if not re.fullmatch(r'[0-9a-f]{40}', commit):
        raise ValueError('Expected the full checked-out Git commit SHA.')
    if not re.fullmatch(r'[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?', version):
        raise ValueError('Invalid release version.')
    html = read_bounded(html_path, LIMIT)
    archive = read_bounded(archive_path, LIMIT + 65536)
    if len(html) < 500 or not html.lstrip().lower().startswith(b'<!doctype html>'):
        raise ValueError('Expected a complete HTML5 build.')
    if not archive.startswith(b'PK\x03\x04') or archive[-22:-18] != b'PK\x05\x06' or archive[-2:] != b'\x00\x00':
        raise ValueError('ZIP has an invalid boundary or archive comment.')
    with zipfile.ZipFile(io.BytesIO(archive)) as package:
        entries = package.infolist()
        if len(entries) != 1 or entries[0].filename != 'index.html':
            raise ValueError('ZIP must contain exactly one root index.html.')
        entry = entries[0]
        kind = stat.S_IFMT(entry.external_attr >> 16)
        if entry.header_offset != 0 or kind not in (0, stat.S_IFREG):
            raise ValueError('Expected a regular root entry.')
        if entry.is_dir() or entry.flag_bits & 1 or entry.compress_type != zipfile.ZIP_DEFLATED:
            raise ValueError('Expected one unencrypted DEFLATE HTML entry.')
        if entry.file_size != len(html) or entry.file_size > LIMIT:
            raise ValueError('ZIP entry size does not match the tested HTML.')
        # The standard ZIP reader independently validates the entry CRC on read.
        with package.open(entry) as stream:
            embedded = stream.read(LIMIT + 1)
        if embedded != html:
            raise ValueError('ZIP HTML differs from the tested build.')
    return {
        'schema': 1,
        'project': 'ShiftVerse',
        'version': version,
        'source_commit': commit,
        'archive': {'name': archive_path.name, 'bytes': len(archive), 'sha256': digest(archive)},
        'entry': {'name': 'index.html', 'bytes': len(html), 'sha256': digest(html)},
    }


def write_manifest(path, report):
    if path.is_symlink() or (path.exists() and not path.is_file()):
        raise ValueError('Manifest destination must be a regular file.')
    temp = None
    try:
        with tempfile.NamedTemporaryFile(mode='w', encoding='utf-8', newline='\n',
                                         dir=path.parent, delete=False) as output:
            temp = Path(output.name)
            json.dump(report, output, indent=2, sort_keys=True)
            output.write('\n')
        os.replace(temp, path)
    finally:
        if temp is not None:
            temp.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--html', type=Path, required=True)
    parser.add_argument('--archive', type=Path, required=True)
    parser.add_argument('--manifest', type=Path, required=True)
    parser.add_argument('--commit', required=True)
    parser.add_argument('--version', required=True)
    args = parser.parse_args()
    try:
        if args.manifest.resolve() in {args.html.resolve(), args.archive.resolve()}:
            raise ValueError('Manifest must not replace either release input.')
        report = verify(args.html, args.archive, args.commit, args.version)
        write_manifest(args.manifest, report)
        print(f"Verified {report['archive']['name']}: {report['archive']['sha256']}")
    except (OSError, ValueError, RuntimeError, zipfile.BadZipFile, zlib.error) as error:
        parser.exit(1, f'Release verification failed: {error}\n')


if __name__ == '__main__':
    main()
