"""Independent release artifact checks; no network or third-party modules."""
import importlib.util
import json
from pathlib import Path
import tempfile
import stat
import zlib
import unittest
import warnings
import zipfile

SCRIPT = Path(__file__).resolve().parents[1] / 'scripts' / 'verify-release.py'
spec = importlib.util.spec_from_file_location('verify_release', SCRIPT)
release = importlib.util.module_from_spec(spec)
spec.loader.exec_module(release)


class ReleaseTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.html = self.root / 'index.html'
        self.archive = self.root / 'shiftverse-itch.zip'
        self.html.write_bytes(b'<!doctype html><html>' + b'x' * 800 + b'</html>')
        self.commit = 'a' * 40
        self.build_zip([('index.html', self.html.read_bytes())])

    def build_zip(self, entries, method=zipfile.ZIP_DEFLATED):
        with zipfile.ZipFile(self.archive, 'w', compression=method) as target:
            for name, data in entries:
                target.writestr(name, data)

    def verify(self):
        return release.verify(self.html, self.archive, self.commit, '0.6.0')

    def test_exact_archive_and_manifest(self):
        report = self.verify()
        self.assertEqual(report['source_commit'], self.commit)
        self.assertEqual(report['entry']['sha256'], release.digest(self.html.read_bytes()))
        self.assertEqual(report['archive']['sha256'], release.digest(self.archive.read_bytes()))
        output = self.root / 'manifest.json'
        release.write_manifest(output, report)
        first = output.read_bytes()
        release.write_manifest(output, self.verify())
        self.assertEqual(output.read_bytes(), first)
        self.assertEqual(json.loads(first), report)

    def test_wrong_same_length_html(self):
        self.build_zip([('index.html', self.html.read_bytes().replace(b'x', b'y'))])
        with self.assertRaisesRegex(ValueError, 'differs'):
            self.verify()

    def test_wrong_size(self):
        self.build_zip([('index.html', b'short')])
        with self.assertRaisesRegex(ValueError, 'size'):
            self.verify()

    def test_nested_or_extra_entries(self):
        for entries in [[('game/index.html', self.html.read_bytes())],
                        [('index.html', self.html.read_bytes()), ('extra.txt', b'extra')]]:
            self.build_zip(entries)
            with self.assertRaisesRegex(ValueError, 'exactly one'):
                self.verify()

    def test_duplicate_entry(self):
        with warnings.catch_warnings():
            warnings.simplefilter('ignore', UserWarning)
            self.build_zip([('index.html', self.html.read_bytes())] * 2)
        with self.assertRaisesRegex(ValueError, 'exactly one'):
            self.verify()

    def test_unsupported_compression(self):
        self.build_zip([('index.html', self.html.read_bytes())], zipfile.ZIP_STORED)
        with self.assertRaisesRegex(ValueError, 'DEFLATE'):
            self.verify()

    def test_truncated_zip(self):
        self.archive.write_bytes(self.archive.read_bytes()[:-22])
        with self.assertRaises((ValueError, zipfile.BadZipFile)):
            self.verify()

    def test_prefixed_and_trailing_data(self):
        original = self.archive.read_bytes()
        for altered in [b'junk' + original, original + b'junk']:
            self.archive.write_bytes(altered)
            with self.assertRaisesRegex(ValueError, 'boundary'):
                self.verify()

    def test_symlink_entry(self):
        entry = zipfile.ZipInfo('index.html')
        entry.create_system = 3
        entry.external_attr = (stat.S_IFLNK | 0o777) << 16
        entry.compress_type = zipfile.ZIP_DEFLATED
        with zipfile.ZipFile(self.archive, 'w') as target:
            target.writestr(entry, self.html.read_bytes())
        with self.assertRaisesRegex(ValueError, 'regular root'):
            self.verify()

    def test_corrupted_data(self):
        damaged = bytearray(self.archive.read_bytes())
        damaged[45] ^= 0xff
        self.archive.write_bytes(damaged)
        with self.assertRaises((ValueError, zipfile.BadZipFile, zlib.error)):
            self.verify()

    def test_invalid_provenance(self):
        with self.assertRaisesRegex(ValueError, 'commit SHA'):
            release.verify(self.html, self.archive, 'main', '0.6.0')
        with self.assertRaisesRegex(ValueError, 'version'):
            release.verify(self.html, self.archive, self.commit, 'latest')

    def test_invalid_html(self):
        self.html.write_bytes(b'x' * 800)
        with self.assertRaisesRegex(ValueError, 'HTML5'):
            self.verify()

    def test_oversize(self):
        self.html.write_bytes(b'x' * (release.LIMIT + 1))
        with self.assertRaisesRegex(ValueError, 'input size'):
            self.verify()

    def test_manifest_rejects_directory(self):
        with self.assertRaisesRegex(ValueError, 'regular file'):
            release.write_manifest(self.root, self.verify())

    def test_missing_archive(self):
        self.archive.unlink()
        with self.assertRaisesRegex(ValueError, 'regular input'):
            self.verify()


if __name__ == '__main__':
    unittest.main()
