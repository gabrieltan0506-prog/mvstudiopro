#!/usr/bin/env python3
"""只读验证归档或顺序分片；不解包到磁盘，不访问网络。

可选上限（仅调用方显式传入时生效，发布/还原的既有调用不传、行为不变）：
  --max-stream-bytes=N        外层 gzip 解压后的 tar 流总字节（含尾部填充）
  --max-member-bytes=N        单个 tar 成员（.json.gz 本身）字节
  --max-total-member-bytes=N  全部成员字节之和
  --max-json-bytes=N          单个成员解压后的 JSON 字节
  --max-total-json-bytes=N    全部成员解压后 JSON 字节之和
  --max-header-bytes=N        单个 pax / GNU 长名扩展头字节
超限即以 archive_limit_exceeded:<种类> 失败（不读完、不把超限内容放进内存）。
"""
import hashlib
import gzip
import io
import json
import re
import sys
import tarfile


LIMIT_KEYS = ("stream", "member", "total_member", "json", "total_json", "header")


class ArchiveLimitExceeded(ValueError):
    def __init__(self, kind):
        super().__init__("archive_limit_exceeded:" + kind)


class CappedStream:
    """计数读取：解压后的 tar 流一旦超过上限立即失败；不接受无界 read()。"""

    def __init__(self, raw, cap):
        self.raw = raw
        self.cap = cap
        self.total = 0

    def read(self, size=-1):
        if size is None or size < 0:
            size = self.cap - self.total + 1
        data = self.raw.read(min(size, self.cap - self.total + 1))
        self.total += len(data)
        if self.total > self.cap:
            raise ArchiveLimitExceeded("stream")
        return data


def bounded_tarinfo(header_cap):
    class BoundedTarInfo(tarfile.TarInfo):
        # pax/GNU 长名扩展头会被 tarfile 整块读入内存；先按头部声明的大小拒绝超限者。
        def _proc_member(self, tar):
            if self.type in (tarfile.GNUTYPE_LONGNAME, tarfile.GNUTYPE_LONGLINK, tarfile.XHDTYPE,
                             tarfile.XGLTYPE, tarfile.SOLARIS_XHDTYPE) and self.size > header_cap:
                raise ArchiveLimitExceeded("header")
            return super()._proc_member(tar)
    return BoundedTarInfo


class PartsReader(io.RawIOBase):
    def __init__(self, paths):
        self.paths = iter(paths)
        self.current = None

    def readable(self):
        return True

    def readinto(self, buf):
        while True:
            if self.current is None:
                try:
                    self.current = open(next(self.paths), "rb")
                except StopIteration:
                    return 0
            count = self.current.readinto(buf)
            if count:
                return count
            self.current.close()
            self.current = None

    def close(self):
        if self.current:
            self.current.close()
        super().close()


def validate(directory, paths, limits=None):
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}(?:-\d{2})?", directory) or not paths:
        raise ValueError("archive_directory_invalid")
    limits = dict(limits or {})
    if set(limits) - set(LIMIT_KEYS) or any(type(v) is not int or v <= 0 for v in limits.values()):
        raise ValueError("archive_limits_invalid")
    bounded = bool(limits)
    seen = set()
    files = items = logical_bytes = json_bytes = 0
    inventory = []
    with PartsReader(paths) as parts, io.BufferedReader(parts) as raw, gzip.GzipFile(fileobj=raw) as zipped:
        stream = CappedStream(zipped, limits["stream"]) if "stream" in limits else zipped
        options = {"tarinfo": bounded_tarinfo(limits["header"])} if "header" in limits else {}
        with tarfile.open(fileobj=stream, mode="r|", **options) as archive:
            for member in archive:
                # 非目录成员的原始名以 / 结尾：tarfile 会去掉斜杠当文件列出，GNU tar 解包却不产生该文件。
                if not member.isdir() and member.name.endswith("/"):
                    raise ValueError("archive_member_invalid:" + member.name)
                name = member.name.rstrip("/")
                components = name.split("/")
                if (not name or name.startswith("/") or "\\" in name
                        or any(c in ("", ".", "..") for c in components)
                        or any(ord(c) < 32 for c in name)
                        or not (name == directory or name.startswith(directory + "/"))):
                    raise ValueError("archive_path_invalid:" + name)
                if name in seen:
                    raise ValueError("archive_duplicate_member:" + name)
                seen.add(name)
                if member.isdir():
                    continue
                if not member.isfile() or not name.endswith(".json.gz") or member.size <= 0:
                    raise ValueError("archive_member_invalid:" + name)
                if bounded and member.issparse():
                    raise ValueError("archive_member_invalid:" + name)
                if member.size > limits.get("member", member.size):
                    raise ArchiveLimitExceeded("member")
                if logical_bytes + member.size > limits.get("total_member", logical_bytes + member.size):
                    raise ArchiveLimitExceeded("total_member")
                with archive.extractfile(member) as source:
                    compressed = source.read()
                with gzip.GzipFile(fileobj=io.BytesIO(compressed)) as payload:
                    # 与生产恢复器相同的 items 数组契约；空数组可合法表示该平台无结果。
                    if "json" in limits or "total_json" in limits:
                        # 分块读出解压内容，超过上限（最多多读 1 字节）立即失败；读到 EOF 时 gzip 照常校验 CRC。
                        cap = min(limits.get("json", 1 << 62), limits.get("total_json", 1 << 62) - json_bytes)
                        decoded = bytearray()
                        while True:
                            chunk = payload.read(min(1024 * 1024, cap + 1 - len(decoded)))
                            if not chunk:
                                break
                            decoded += chunk
                            if len(decoded) > cap:
                                raise ArchiveLimitExceeded("json" if len(decoded) > limits.get("json", 1 << 62) else "total_json")
                        json_bytes += len(decoded)
                        value = json.load(io.TextIOWrapper(io.BytesIO(decoded), encoding="utf-8"))
                    else:
                        value = json.load(io.TextIOWrapper(payload, encoding="utf-8"))
                if not isinstance(value, dict) or not isinstance(value.get("items"), list):
                    raise ValueError("archive_json_invalid:" + name)
                inventory.append({"path": name[len(directory)+1:], "bytes": member.size, "sha256": hashlib.sha256(compressed).hexdigest(), "items": len(value["items"])})
                files += 1
                items += len(value["items"])
                logical_bytes += member.size
        # tar 在末尾零块停止；继续读完整 gzip 尾部，拒绝 CRC 错误和拼接的隐藏内容。
        while True:
            rest = stream.read(1024 * 1024)
            if not rest:
                break
            if any(rest):
                raise ValueError("archive_trailing_content")
    if files == 0:
        raise ValueError("archive_content_empty:" + directory)
    return {"dir": directory, "files": files, "items": items, "logicalBytes": logical_bytes, "inventory": sorted(inventory, key=lambda row: row["path"])}


def parse_arguments(argv):
    limits = {}
    while argv and argv[0].startswith("--"):
        match = re.fullmatch(r"--max-(stream|member|total-member|json|total-json|header)-bytes=([1-9][0-9]{0,15})", argv[0])
        key = match and match.group(1).replace("-", "_")
        if not match or key in limits:
            raise ValueError("archive_limits_invalid")
        limits[key] = int(match.group(2))
        argv = argv[1:]
    if not argv:
        raise ValueError("archive_directory_invalid")
    return argv[0], argv[1:], limits


if __name__ == "__main__":
    try:
        directory, paths, limits = parse_arguments(sys.argv[1:])
        print(json.dumps(validate(directory, paths, limits), ensure_ascii=False))
    except Exception as error:
        print("归档发布前验证失败: " + str(error), file=sys.stderr)
        sys.exit(1)
