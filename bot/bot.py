"""Personal Telegram file index. Standard library only. No media downloads."""
import getpass
import json
import os
from pathlib import Path
import re
import sqlite3
import time
from urllib import request, error

HELP = """Send a file in this private chat to index it. Send as a document to preserve the original.
 /list — latest entries
 /find words — search by name
 /get 7 — return file #7
 /forget 7 — remove the index entry only
 /stats — indexed file count and size
 /id — your Telegram ID
This chat is separate from your encrypted desktop vault. Do not send secrets, passwords or login codes."""
MEDIA = {"document": "Document", "video": "Video", "audio": "Audio",
         "photo": "Photo", "voice": "Voice", "animation": "Animation"}


class APIError(Exception):
    def __init__(self, code, wait=0):
        self.code = code
        self.wait = wait


def telegram(token):
    opener = request.build_opener(NoRedirect())

    def call(method, **args):
        req = request.Request("https://api.telegram.org/bot" + token + "/" + method,
                              data=json.dumps(args).encode(), headers={"Content-Type": "application/json"})
        try:
            with opener.open(req, timeout=50) as response:
                result = json.load(response)
        except error.HTTPError as exc:
            try:
                result = json.load(exc)
            except ValueError:
                raise APIError(exc.code) from None
        if not result.get("ok"):
            raise APIError(result.get("error_code", 500), result.get("parameters", {}).get("retry_after", 0))
        return result["result"]
    return call


class NoRedirect(request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


class Bot:
    def __init__(self, db, allowed, call):
        self.db, self.allowed, self.call = db, allowed, call
        db.executescript("""
        CREATE TABLE IF NOT EXISTS files (
            id INTEGER PRIMARY KEY AUTOINCREMENT, owner INTEGER NOT NULL, message INTEGER NOT NULL,
            kind TEXT NOT NULL, ref TEXT NOT NULL, name TEXT NOT NULL, size INTEGER, UNIQUE(owner,message));
        CREATE INDEX IF NOT EXISTS private_list ON files(owner,id);
        CREATE TABLE IF NOT EXISTS cursor (id INTEGER PRIMARY KEY, value INTEGER);
        INSERT OR IGNORE INTO cursor VALUES(1,0);
        """)

    def handle(self, msg):
        chat = msg.get("chat", {})
        uid = msg.get("from", {}).get("id")
        if not uid or chat.get("type") != "private" or chat.get("id") != uid:
            return

        def say(text):
            self.call("sendMessage", chat_id=uid, text=text, link_preview_options={"is_disabled": True})

        text = msg.get("text", "").strip()
        cmd, _, arg = text.partition(" ")
        cmd = cmd.lower().split("@")[0]
        arg = arg.strip()
        if cmd == "/id":
            return say(f"Your Telegram ID is {uid}.")
        if uid not in self.allowed:
            return say("Private bot. Use /id to see your own ID.") if cmd == "/start" else None
        for kind in ("animation","document","video","photo","audio","voice"):
            if not msg.get(kind):
                continue
            obj = msg[kind][-1] if kind == "photo" else msg[kind]
            name = " ".join(obj.get("file_name", "").split())[:240] or f"{kind}-{msg['message_id']}"
            with self.db:
                self.db.execute("INSERT OR IGNORE INTO files(owner,message,kind,ref,name,size) VALUES(?,?,?,?,?,?)",
                                (uid, msg["message_id"], kind, obj["file_id"], name, obj.get("file_size")))
                fid = self.db.execute("SELECT id FROM files WHERE owner=? AND message=?", (uid,msg["message_id"])).fetchone()[0]
            return say(f"Indexed #{fid} · {name}\n/get {fid}")
        if cmd in ("/list", "/find"):
            if cmd == "/find" and not arg:
                return say("Example — /find invoice")
            term = arg if cmd == "/find" else ""
            page = int(arg) if cmd == "/list" and re.fullmatch("[1-9][0-9]{0,5}",arg) else 1
            rows = self.db.execute("SELECT id,name FROM files WHERE owner=? AND instr(lower(name),lower(?))>0 ORDER BY id DESC LIMIT 11 OFFSET ?",
                                   (uid,term,10*(page-1))).fetchall()
            reply = "\n".join(f"#{fid} · {name[:130]}" for fid,name in rows[:10])
            if len(rows)>10:
                reply += f"\n/list {page+1}" if cmd=="/list" else "\nShowing 10 matches. Try a more specific name."
            return say(reply or "No files found.")
        if cmd == "/stats":
            count, size, unknown = self.db.execute("SELECT count(*),coalesce(sum(size),0),count(*)-count(size) FROM files WHERE owner=?", (uid,)).fetchone()
            return say(f"{count} files · {size:,} known bytes · {unknown} sizes unavailable")
        if cmd in ("/get","/forget"):
            if not re.fullmatch("[1-9][0-9]{0,17}",arg):
                return say(f"Example — {cmd} 7")
            row = self.db.execute("SELECT kind,ref FROM files WHERE owner=? AND id=?", (uid,int(arg))).fetchone()
            if not row:
                return say("File not found.")
            if cmd == "/forget":
                with self.db:
                    self.db.execute("DELETE FROM files WHERE owner=? AND id=?", (uid,int(arg)))
                return say("Removed from the index. Telegram messages are unchanged.")
            kind, ref = row
            try:
                return self.call("send"+MEDIA[kind], chat_id=uid, **{kind:ref})
            except APIError as exc:
                if exc.code != 400:
                    raise
                return say("Telegram could not resend this file. Check the original message.")
        return say(HELP)

    def poll(self):
        offset = self.db.execute("SELECT value FROM cursor WHERE id=1").fetchone()[0]
        updates = self.call("getUpdates", offset=offset, timeout=30, limit=20, allowed_updates=["message"])
        for update in updates:
            try:
                self.handle(update.get("message",{}))
            except APIError as exc:
                if exc.code not in (400,403):
                    raise
            with self.db:
                self.db.execute("UPDATE cursor SET value=? WHERE id=1", (update["update_id"]+1,))


def main():
    os.umask(0o077)
    token = os.getenv("VDRIVE_BOT_TOKEN") or getpass.getpass("BotFather token (hidden): ").strip()
    if not re.fullmatch(r"[0-9]+:[A-Za-z0-9_-]{20,}",token):
        raise SystemExit("Check the BotFather token.")
    ids = os.getenv("VDRIVE_ALLOWED_IDS") or input("Allowed numeric Telegram IDs, separated by commas (Return for /id only): ")
    if ids and not re.fullmatch(r"\s*[1-9]\d{0,17}(\s*,\s*[1-9]\d{0,17})*\s*",ids):
        raise SystemExit("Use numeric IDs only.")
    allowed = {int(s) for s in ids.split(",") if s.strip()}
    root = Path.home() / ".vdrive-bot"
    root.mkdir(mode=0o700,exist_ok=True)
    bot = Bot(sqlite3.connect(root / (token.split(":")[0]+".sqlite3")),allowed,telegram(token))
    print("Bot running. Press Control+C to stop." if allowed else "ID-only mode. Send /id to your bot, stop and reopen with that ID.",flush=True)
    backoff = 2
    while True:
        try:
            bot.poll()
            backoff = 2
        except APIError as exc:
            if exc.code in (401,404,409):
                raise SystemExit("Check token, webhooks or another running instance.")
            print(f"Telegram error {exc.code}. Retrying.")
            time.sleep(max(exc.wait, backoff))
            backoff = min(backoff*2,60)
        except (OSError, ValueError):
            print("Network unavailable. Retrying.")
            time.sleep(backoff)
            backoff = min(backoff*2,60)


if __name__=="__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("Stopped.")
    except Exception:
        raise SystemExit("Bot stopped. Check your connection and local database permissions.") from None
