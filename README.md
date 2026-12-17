# Vdrive

![Vdrive — encrypted storage](public/vdrive-thumbnail.png)

Vdrive is a desktop client that encrypts file contents and file metadata locally
before storing encrypted copies in Telegram Saved Messages.

This project is security-sensitive software. Treat the current release as a
public beta until you have reviewed the code and tested it with expendable data.

Start with **START HERE.txt**. The packaged **Vdrive-for-Mac.zip** includes its
own Python runtimes and does not require Python to be installed. The source
checkout launchers (`Open Vdrive.command` and `Start Bot.command`) require
Python 3.10 or later, preferably 3.12 or 3.13. The desktop uses the bundled
React UI in a native pywebview window. The existing Tauri source remains
available for the browser-style demo; running Tauri by itself does not start
the Telegram bridge. There is no signing or notarization in this open build.

## Privacy summary

Vdrive does not send plaintext file contents to Telegram. Telegram can still
observe account identity, approximate encrypted file sizes, message timing and
that the account is using Telegram. The app does not provide anonymous storage,
password recovery or a third-party security audit. Never share your vault
passphrase with a recipient unless you intend to grant access.

## Desktop vault

The sign-in screen includes a country calling code picker and a guide to getting
your API ID and API hash. Vdrive uses Telethon with an
The first login authorizes a Telegram client with account access. After the
vault is unlocked, Vdrive stores the Telethon session and API credentials in an
encrypted local file protected by the Vdrive passphrase. Review the code before
entering credentials. The vault uses Saved Messages only. Closing the app keeps
the encrypted session so the next launch asks only for the vault passphrase.
Use Sign out when you want to revoke the local session; after a crash or failed
logout, check Telegram's Devices list for sessions that need revoking. Lock
clears the active vault key and file list from application state while keeping
Telegram signed in. This does not guarantee memory erasure.

### Folders and uploads

Click New folder or press Shift–Command–N. Open a folder to add subfolders.
Use the path above the file list or the sidebar to navigate. The folder menu
lets you rename, move or send a folder to Trash. Drag an existing file or
folder onto its destination, or select a file and choose Move. Search covers
the entire vault and shows the location of each result.

Drag files, whole folders or a mix of both into the window or onto a folder.
You can also use Upload folder to choose one or more folders and Add file to
select multiple files. The uploader keeps subfolders and empty folders. If a
folder name already exists, Vdrive creates a numbered copy. Files with any
extension or no extension are accepted. Files are encrypted separately on
this Mac before transmission. Use Upload folder for hidden files, which Finder
drag-and-drop may omit. Review the folder contents first, including hidden files.
The native picker skips symlinks and special filesystem entries and reports
unreadable files. The per-file size limit includes 16 bytes for encryption.
Vdrive uses 2 GB for regular accounts and 4 GB for Premium. If interrupted,
refresh to see what was saved before retrying the remaining files.

Vdrive stores the folder tree and moves as encrypted VdriveLayoutV1 messages
in Saved Messages. Keep these messages to preserve organization. New uploads
can also include the original folder ID in their encrypted caption. Older
files appear at the top level until moved. Other Macs can load the same
folders by unlocking the same vault or using Refresh. Earlier releases show
a flat list. Folder names are private, while Telegram can see the number and
timing of changes.

Use Telegram itself to manage the underlying messages. Deleting a file message
removes its backing copy. Avoid concurrent first-time setup from multiple devices.
If an existing vault unexpectedly offers creation, stop and check Saved Messages.

### Encryption and recovery

A VdriveVaultV1 text message holds the random 16-byte salt and an authenticated
check value. Scrypt derives a 32-byte key with N=65536, r=8 and p=1. Each file
has an independent random 256-bit key and 96-bit IV. The VdriveFileV1 caption
uses AES-GCM under the vault key to protect the filename, length, content key and IV.
The file uses streaming AES-256-GCM with its caption as authenticated data.
The final 16 bytes are the authentication tag. Telegram sees approximate sizes,
timing, the marker and which messages are Vdrive files. Protect the passphrase
against offline guessing. No audit or password reset is provided. Preserve the
marker, original message captions, passphrase and independent backups.

Downloads use a private temporary directory and are published only after verification.
Choose a new filename on a local filesystem supporting hard links such as APFS.
Allow temporary disk space for both ciphertext and plaintext. Abrupt termination
may leave temporary files. Stored file names are untrusted. Inspect downloads
before opening them.

### Traffic and limits

The universal Mac app includes its dependencies. Sign-in and the Telegram connection require data.
Unlock and Refresh search Saved Messages for matching captions. Large vaults
can take longer to index. Local search and sorting do not transfer file contents.
Uploads and downloads transfer the full encrypted file plus protocol overhead.
No resumable transfers. A two-hour operation timeout applies. After interruption,
refresh before retrying to avoid duplicates. This build uses conservative limits
of 2,000,000,000 bytes or 4,000,000,000 bytes for Premium including the tag.
Telegram restrictions apply. Vdrive does not guarantee unlimited retention.

## Private chat bot

The bot is a separate Bot API client. It uses long polling and a per-bot SQLite
index under ~/.vdrive-bot containing owner IDs, file references, names and sizes
in plaintext. Protect this directory and the bot token. No link to the personal
desktop vault exists. Send documents, photos, voice, video, animations or audio
to an allowed private chat. Telegram handles the media. The bot reuses file IDs
and does not download the payload. References can become unavailable. It cannot
restore the index from chat history. Back up the index separately if needed.

Commands include /id, /list, /list 2, /find invoice, /get 7, /stats and /forget 7.
The last command removes only the index record. With no allowlist only /id and
a short start reply work. For unattended use set VDRIVE_BOT_TOKEN and
VDRIVE_ALLOWED_IDS in a private process environment, then run python3 bot/bot.py.
Use one instance per bot token and no active webhook. Do not commit secrets.

## Development

From the project root, use npm ci, npm run build, then python3 desktop/build_preview.py
to refresh the self-contained HTML used by both the demo and the Mac launcher.
For a manual Python setup, create a virtual environment and install
desktop/requirements.txt, then run python3 desktop/launch.py.
Run python3 tests/services.py with those dependencies and
node --experimental-strip-types tests/folders.mjs with Node 24.

Local checks cover the production build, browser layouts, simulated login and
two-step verification, encryption round trips, modified data, incorrect credentials,
no-overwrite protection, account separation and bot retrieval using test doubles.
No live Telegram account, public deployment, independent security audit or native
macOS runtime was tested. Test with expendable data before relying on it.

For distribution review Telegram's terms, obtain an application ID for your own
published client and review whether your intended app meets its client requirements.
Do not distribute personal credentials.

- https://core.telegram.org/api/terms
- https://core.telegram.org/api/obtaining_api_id
- https://core.telegram.org/bots/api
- https://telegram.org/faq
