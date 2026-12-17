"""Encrypted local Telegram session storage.

The session is useful for convenience but is never stored in plaintext. The
Vdrive passphrase derives the key, so closing the app does not require a new
Telegram code while signing out still removes the saved session.
"""
import base64
import json
import os
import sys
from pathlib import Path

from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.scrypt import Scrypt

TAG = b"VdriveTelegramSessionV1"


def path():
    override = os.environ.get("VDRIVE_SESSION_PATH")
    if override:
        return Path(override).expanduser()
    if sys.platform == "darwin":
        root = Path.home() / "Library" / "Application Support" / "Vdrive"
    elif os.name == "nt":
        root = Path(os.environ.get("APPDATA", Path.home())) / "Vdrive"
    else:
        root = Path(os.environ.get("XDG_CONFIG_HOME", Path.home() / ".config")) / "Vdrive"
    return root / "telegram-session.v1"


def exists():
    return path().is_file()


def _key(password, salt):
    return Scrypt(salt=salt, length=32, n=2**16, r=8, p=1).derive(password.encode())


def save(password, data):
    salt = os.urandom(16)
    iv = os.urandom(12)
    raw = json.dumps(data, separators=(",", ":")).encode()
    blob = salt + iv + AESGCM(_key(password, salt)).encrypt(iv, raw, TAG)
    target = path()
    target.parent.mkdir(parents=True, exist_ok=True)
    temporary = target.with_suffix(".tmp")
    temporary.write_text(base64.urlsafe_b64encode(blob).decode(), encoding="ascii")
    try:
        os.chmod(temporary, 0o600)
    except OSError:
        pass
    temporary.replace(target)


def load(password):
    raw = base64.urlsafe_b64decode(path().read_text(encoding="ascii"))
    if len(raw) < 28:
        raise ValueError("Invalid saved Telegram session")
    salt, iv, ciphertext = raw[:16], raw[16:28], raw[28:]
    data = json.loads(AESGCM(_key(password, salt)).decrypt(iv, ciphertext, TAG))
    if not isinstance(data, dict) or not data.get("session") or not data.get("api_id") or not data.get("api_hash"):
        raise ValueError("Invalid saved Telegram session")
    return data


def remove():
    try:
        path().unlink()
    except FileNotFoundError:
        pass
