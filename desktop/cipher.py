"""Vdrive v1: encrypted searchable metadata and authenticated, streaming content."""
import base64
import json
import os
import stat
import tempfile
from pathlib import Path

from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.scrypt import Scrypt

MARK = "VdriveVaultV1 "
FILE = "VdriveFileV1 "
BLOCK = 1024 * 1024


def derive(password, salt):
    if len(password) < 12:
        raise ValueError("Use at least 12 characters.")
    return Scrypt(salt=salt, length=32, n=2**16, r=8, p=1).derive(password.encode())


def seal(key, data, tag):
    iv = os.urandom(12)
    return base64.urlsafe_b64encode(iv + AESGCM(key).encrypt(iv, data, tag)).decode()


def unseal(key, blob, tag):
    raw = base64.urlsafe_b64decode(blob)
    return AESGCM(key).decrypt(raw[:12], raw[12:], tag)


def new_marker(password):
    salt = os.urandom(16)
    key = derive(password, salt)
    return key, MARK + salt.hex() + " " + seal(key, b"Vdrive", MARK.encode())


def unlock(password, marker):
    prefix, salt, check = marker.split()
    if prefix != MARK.strip() or len(salt) != 32:
        raise ValueError()
    key = derive(password, bytes.fromhex(salt))
    if unseal(key, check, MARK.encode()) != b"Vdrive":
        raise ValueError()
    return key


def metadata(key, caption):
    if not caption.startswith(FILE):
        raise ValueError()
    data = json.loads(unseal(key, caption[len(FILE):], FILE.encode()))
    name = data["name"]
    if not name or name in (".", "..") or any(c in name for c in "/\\\0"):
        raise ValueError()
    if type(data["size"]) is not int or data["size"] < 0:
        raise ValueError()
    return data


class EncryptedFile:
    """Encrypt selected and dropped files with the same authenticated format."""
    def __init__(self, key, name, size, parent, destination, modified=None, created=None):
        if not name or name in (".", "..") or any(c in name for c in "/\\\0"):
            raise ValueError("Invalid file name")
        content = os.urandom(32)
        iv = os.urandom(12)
        data = dict(name=name, size=size, key=content.hex(), iv=iv.hex())
        for field, timestamp in (("modified", modified), ("created", created)):
            if timestamp is not None and 0 < int(timestamp) < 8640000000000000:
                data[field] = int(timestamp)
        if parent:
            data["parent"] = parent
        self.caption = FILE + seal(key, json.dumps(data, ensure_ascii=False).encode(), FILE.encode())
        if len(self.caption) > 1000:
            raise ValueError("Name too long")
        self.ctx = Cipher(algorithms.AES(content), modes.GCM(iv)).encryptor()
        self.ctx.authenticate_additional_data(self.caption.encode())
        self.size = size
        self.out = destination.open("xb")

    def write(self, block):
        if self.out.tell() + len(block) > self.size:
            raise OSError("File length changed")
        self.out.write(self.ctx.update(block))

    def finish(self):
        if self.out.tell() != self.size:
            raise OSError("Incomplete file")
        self.out.write(self.ctx.finalize())
        self.out.write(self.ctx.tag)
        self.out.close()
        return self.caption

    def close(self):
        self.out.close()


def encrypt(key, source, destination, parent=0, expected_size=None):
    # Reopen each component relative to a directory descriptor. A folder replaced
    # by a link between the Finder scan and encryption must not redirect a read.
    if expected_size is None:
        stream = source.open("rb")
    else:
        source = source.absolute()
        flags = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW
        directory = os.open(source.anchor, flags)
        try:
            for part in source.parts[1:-1]:
                child = os.open(part, flags, dir_fd=directory)
                os.close(directory)
                directory = child
            fd = os.open(source.name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=directory)
            stream = os.fdopen(fd, "rb")
        finally:
            os.close(directory)
    with stream as inp:
        info = os.fstat(inp.fileno())
        size = info.st_size
        if not stat.S_ISREG(info.st_mode) or (expected_size is not None and size != expected_size):
            raise OSError("File changed")
        writer = EncryptedFile(key, source.name, size, parent, destination,
                               info.st_mtime_ns // 1_000_000, getattr(info, "st_birthtime", 0) * 1000)
        try:
            while block := inp.read(BLOCK):
                writer.write(block)
            return writer.finish()
        finally:
            writer.close()


def decrypt(key, caption, source, target):
    data = metadata(key, caption)
    if source.stat().st_size != data["size"] + 16:
        raise ValueError()
    # Only publish authenticated output. Never replace an existing file.
    with source.open("rb") as inp, tempfile.TemporaryDirectory(dir=target.parent) as tmp:
        stage = Path(tmp) / "output"
        inp.seek(-16, 2)
        tag = inp.read(16)
        inp.seek(0)
        ctx = Cipher(algorithms.AES(bytes.fromhex(data["key"])),
                     modes.GCM(bytes.fromhex(data["iv"]), tag)).decryptor()
        ctx.authenticate_additional_data(caption.encode())
        with stage.open("xb") as out:
            remaining = data["size"]
            while remaining:
                block = inp.read(min(BLOCK, remaining))
                if not block:
                    raise ValueError()
                remaining -= len(block)
                out.write(ctx.update(block))
            out.write(ctx.finalize())
        os.link(stage, target)
