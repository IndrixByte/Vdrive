# Privacy notes

Vdrive uses the Telegram account and API credentials entered by the user to
connect to Telegram. File content and encrypted metadata are encrypted locally
before upload. The app uses an in-memory Telegram session and does not write a
session file or vault passphrase to disk.

Telegram still receives the encrypted messages and can see account identity,
message timing and approximate ciphertext sizes. The optional bot has separate
behavior and stores its local index under `~/.vdrive-bot`; that index contains
plaintext names and sizes, so protect or disable the bot if that metadata is
sensitive.

This document is informational and is not a substitute for a jurisdiction-
specific privacy policy before operating a public hosted service.
