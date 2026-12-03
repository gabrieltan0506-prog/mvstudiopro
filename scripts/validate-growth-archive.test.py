"""真实 tar/gzip 异常输入回归；全部数据均为隔离夹具。"""
import gzip
import importlib.util
import io
import json
import os
from pathlib import Path
import resource
import subprocess
import sys
import tarfile
import tempfile
import unittest
import zlib

spec = importlib.util.spec_from_file_location('validator', Path(__file__).with_name('validate-growth-archive.py'))
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
DIR = '2026-09-11-01'

class ArchiveValidationTests(unittest.TestCase):
    def bundle(self, members):
        raw = io.BytesIO()
        with tarfile.open(fileobj=raw, mode='w') as archive:
            for name, kind, body in members:
                entry = tarfile.TarInfo(name)
                entry.type = kind
                if kind in (tarfile.SYMTYPE, tarfile.LNKTYPE):
                    entry.linkname = '/outside/valuable'
                if kind == tarfile.REGTYPE:
                    entry.size = len(body)
                archive.addfile(entry, io.BytesIO(body) if kind == tarfile.REGTYPE else None)
        return gzip.compress(raw.getvalue())

    def validate(self, raw):
        with tempfile.NamedTemporaryFile() as f:
            f.write(raw); f.flush()
            return module.validate(DIR, [f.name])

    def normal(self):
        return (DIR + '/items.json.gz', tarfile.REGTYPE, gzip.compress(b'{"items":[{"id":"test"}]}'))

    def test_path_traversal_absolute_and_wrong_root(self):
        for name in [DIR + '/../escape.json.gz', '/absolute.json.gz', 'wrong/items.json.gz', DIR + '/./items.json.gz']:
            with self.subTest(name=name), self.assertRaisesRegex(ValueError, 'archive_path_invalid'):
                self.validate(self.bundle([(name, *self.normal()[1:])]))

    def test_duplicate_member(self):
        with self.assertRaisesRegex(ValueError, 'archive_duplicate_member'):
            self.validate(self.bundle([self.normal(), self.normal()]))

    def test_link_and_special_file(self):
        for kind in [tarfile.SYMTYPE, tarfile.LNKTYPE, tarfile.FIFOTYPE, tarfile.CHRTYPE]:
            with self.subTest(kind=kind), self.assertRaisesRegex(ValueError, 'archive_member_invalid'):
                self.validate(self.bundle([self.normal(), (DIR + '/danger', kind, b'')]))

    def test_nested_empty_directories(self):
        with self.assertRaisesRegex(ValueError, 'archive_content_empty'):
            self.validate(self.bundle([(DIR, tarfile.DIRTYPE, b''), (DIR + '/nested', tarfile.DIRTYPE, b'')]))

    def test_zero_file_and_unsupported_file(self):
        for name, body in [(DIR + '/zero.json.gz', b''), (DIR + '/readme.txt', b'data')]:
            with self.subTest(name=name), self.assertRaisesRegex(ValueError, 'archive_member_invalid'):
                self.validate(self.bundle([(name, tarfile.REGTYPE, body)]))

    def test_truncated_outer_gzip(self):
        with self.assertRaises(EOFError):
            self.validate(self.bundle([self.normal()])[:-6])

    def test_bad_outer_crc(self):
        raw = bytearray(self.bundle([self.normal()])); raw[-8] ^= 1
        with self.assertRaises(gzip.BadGzipFile):
            self.validate(raw)

    def test_normal_nested_and_empty_items_contract(self):
        raw = self.bundle([(DIR + '/nested/data.json.gz', tarfile.REGTYPE, gzip.compress(b'{"items":[]}')), self.normal()])
        self.assertEqual(self.validate(raw)['files'], 2)

    # 下列为旧版冷备整包核对路径专用的有界模式（仅调用方显式传入上限时生效）。
    def validate_limited(self, raw, **limits):
        with tempfile.NamedTemporaryFile() as f:
            f.write(raw); f.flush()
            return module.validate(DIR, [f.name], limits)

    def test_regular_file_with_trailing_slash_is_rejected(self):
        # tarfile 去掉斜杠当文件列出，GNU tar 解包却不产生该文件：两边不一致，必须拒绝。
        payload = gzip.compress(b'{"items":[]}')
        entry = tarfile.TarInfo(DIR + '/items.json.gz/')
        entry.type = tarfile.REGTYPE
        entry.size = len(payload)
        raw = io.BytesIO(entry.tobuf(tarfile.GNU_FORMAT) + payload + b'\0' * (512 - len(payload) % 512) + b'\0' * 1024)
        with self.assertRaisesRegex(ValueError, 'archive_member_invalid'):
            self.validate(gzip.compress(raw.getvalue()))
        with self.assertRaisesRegex(ValueError, 'archive_member_invalid'):
            self.validate_limited(gzip.compress(raw.getvalue()), stream=1 << 20)

    def test_limits_reject_each_kind(self):
        normal = self.bundle([self.normal()])
        self.assertEqual(self.validate_limited(normal, stream=1 << 20, member=1 << 20, total_member=1 << 20,
                                               json=1 << 20, total_json=1 << 20, header=1 << 16)['files'], 1)
        big = gzip.compress(b'{"items":[' + b' ' * 4096 + b']}')
        with self.assertRaisesRegex(ValueError, 'archive_limit_exceeded:json'):
            self.validate_limited(self.bundle([(DIR + '/big.json.gz', tarfile.REGTYPE, big)]), json=1024)
        two = self.bundle([(DIR + '/a.json.gz', tarfile.REGTYPE, big), (DIR + '/b.json.gz', tarfile.REGTYPE, big)])
        with self.assertRaisesRegex(ValueError, 'archive_limit_exceeded:total_json'):
            self.validate_limited(two, json=8192, total_json=6000)
        with self.assertRaisesRegex(ValueError, 'archive_limit_exceeded:member'):
            self.validate_limited(two, member=len(big) - 1)
        with self.assertRaisesRegex(ValueError, 'archive_limit_exceeded:total_member'):
            self.validate_limited(two, total_member=len(big) + 1)
        # tar 结束块之后填大量零：流总量超限即停，不会无界读下去。
        padded = gzip.compress(gzip.decompress(normal) + b'\0' * (4 << 20))
        with self.assertRaisesRegex(ValueError, 'archive_limit_exceeded:stream'):
            self.validate_limited(padded, stream=1 << 20)
        self.assertEqual(self.validate(padded)['files'], 1)  # 不带上限的既有调用行为不变
        # 超大 pax 扩展头在整块读入内存之前就拒绝。
        raw = io.BytesIO()
        with tarfile.open(fileobj=raw, mode='w', format=tarfile.PAX_FORMAT) as archive:
            data = gzip.compress(b'{"items":[]}')
            entry = tarfile.TarInfo(DIR + '/pax.json.gz')
            entry.size = len(data)
            entry.pax_headers = {'comment': 'x' * 200000}
            archive.addfile(entry, io.BytesIO(data))
        with self.assertRaisesRegex(ValueError, 'archive_limit_exceeded:header'):
            self.validate_limited(gzip.compress(raw.getvalue()), header=1 << 16)

    def test_invalid_limit_arguments(self):
        for limits in [{'unknown': 1}, {'json': 0}, {'json': '1'}]:
            with self.subTest(limits=limits), self.assertRaisesRegex(ValueError, 'archive_limits_invalid'):
                self.validate_limited(self.bundle([self.normal()]), **limits)
        for argv in [['--max-json-bytes=0', DIR], ['--max-json-bytes=1', '--max-json-bytes=2', DIR], ['--bogus=1', DIR], ['--max-json-bytes=1']]:
            with self.subTest(argv=argv), self.assertRaises(ValueError):
                module.parse_arguments(argv)
        self.assertEqual(module.parse_arguments([DIR, 'a', 'b']), (DIR, ['a', 'b'], {}))

    def test_decompression_bomb_rejected_without_large_memory(self):
        # 2.6 KB 的 tar.gz，内层成员解压后 1.5 GiB：不设上限时验证器峰值内存约 3 GB；
        # 以旧版核对实际使用的上限跑真实命令行，须在上限处失败且子进程峰值内存远小于炸弹体积。
        compressor = zlib.compressobj(9, zlib.DEFLATED, 31)
        chunk = b'\0' * (1 << 20)
        inner = b''.join([compressor.compress(chunk) for _ in range(1536)] + [compressor.flush()])
        with tempfile.TemporaryDirectory() as tmp:
            bundle = os.path.join(tmp, 'bomb.tar.gz')
            with open(bundle, 'wb') as f:
                f.write(self.bundle([(DIR + '/bomb.json.gz', tarfile.REGTYPE, inner)]))
            self.assertLess(os.path.getsize(bundle), 4096)
            limits = ['--max-stream-bytes=268435456', '--max-member-bytes=67108864', '--max-total-member-bytes=268435456',
                      '--max-json-bytes=134217728', '--max-total-json-bytes=1073741824', '--max-header-bytes=65536']
            before = resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss
            result = subprocess.run([sys.executable, '-I', str(Path(__file__).with_name('validate-growth-archive.py')), *limits, DIR, bundle],
                                    capture_output=True, text=True, timeout=120)
            peak_kib = resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss
        self.assertEqual(result.returncode, 1)
        self.assertIn('archive_limit_exceeded:json', result.stderr)
        self.assertGreaterEqual(peak_kib, before)
        self.assertLess(peak_kib, 400 * 1024, '有界模式峰值内存应远低于 1.5 GiB 炸弹体积')

if __name__ == '__main__':
    unittest.main(verbosity=2)
