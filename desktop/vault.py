import asyncio
import base64
import hashlib
import json
import os
import re
import tempfile
from pathlib import Path
from telethon import TelegramClient, errors
from telethon.sessions import MemorySession, StringSession
from cryptography.exceptions import InvalidTag
import cipher
import layout
import imports
import session_store
from layout import Layout, Notice


class SizeLimit(Notice):
    pass


class DroppedFile:
    """A single, ordered stream from WebKit. Only ciphertext touches disk."""
    def __init__(self, key, name, size, parent, modified=None):
        self.token = os.urandom(16).hex()
        self.tmp = tempfile.TemporaryDirectory()
        self.path = Path(self.tmp.name) / (os.urandom(14).hex() + ".vd")
        try:
            self.writer = cipher.EncryptedFile(key, name, size, parent, self.path, modified)
        except Exception:
            self.tmp.cleanup()
            raise

    def append(self, offset, encoded):
        if offset != self.writer.out.tell() or not 0 < len(encoded) <= 2 * cipher.BLOCK:
            raise Notice("File transfer interrupted. Drop the file again.")
        self.writer.write(base64.b64decode(encoded, validate=True))

    def close(self):
        try:
            self.writer.close()
        finally:
            self.tmp.cleanup()


class Vault:
    def __init__(self, choose, choose_folders=None, progress=None, byte_progress=None):
        self.choose = choose
        self.choose_folders = choose_folders
        self.progress = progress
        self.byte_progress = byte_progress
        self.client = None
        self.drop = None
        self.picking = False
        self.deletion_task = None
        self.deletion_status = ""
        self.profile = None
        self.cancel_requested = False
        self.stop_requested = False
        self.pause_requested = False
        self.transfer_ids = []
        self.undo_stack = []
        self.redo_stack = []
        self.reset()

    def clear_files(self):
        self.selections = {}
        self.files = {}
        self.layout = Layout()
        self.cancel_drop()

    def cancel_drop(self):
        if self.drop:
            drop, self.drop = self.drop, None
            drop.close()

    def reset(self):
        self.key = self.marker = self.phone = self.code_hash = None
        self.phase = "resume" if session_store.exists() else "login"
        self.clear_files()
        self.limit = 2_000_000_000

    async def close(self, logout=False):
        client, self.client = self.client, None
        if self.deletion_task and not self.deletion_task.done():
            self.deletion_task.cancel()
        self.deletion_task = None
        if client:
            try:
                if logout:
                    await asyncio.wait_for(client.log_out(), 10)
            finally:
                if client.is_connected():
                    await client.disconnect()
        if logout:
            session_store.remove()
        self.reset()

    def save_session(self, password):
        if not self.client or not self.marker or not hasattr(self.client, "session"):
            return
        session = self.client.session.save()
        if not session:
            return
        session_store.save(password, {
            "session": session,
            "api_id": int(self.client.api_id),
            "api_hash": self.client.api_hash,
            "phone": self.phone or "",
            "marker": self.marker,
        })

    async def signed_in(self):
        me = await self.client.get_me()
        if not me:
            raise Notice("Telegram sign-in did not complete.")
        self.phone = self.code_hash = None
        self.profile = {
            "id": int(getattr(me, "id", 0) or 0),
            "username": getattr(me, "username", "") or "",
            "display_name": " ".join(filter(None, (getattr(me, "first_name", ""), getattr(me, "last_name", "")))),
            "phone": getattr(me, "phone", "") or self.phone or "",
        }
        self.limit = 4_000_000_000 if me.premium else 2_000_000_000
        self.phase = "check"
        await self.check()

    async def check(self):
        async for msg in self.client.iter_messages("me", search=cipher.MARK.strip(), limit=20):
            if (msg.raw_text or "").startswith(cipher.MARK) and not msg.fwd_from:
                self.marker = msg.raw_text
                self.phase = "unlock"
                return
        async for msg in self.client.iter_messages("me", search=cipher.FILE.strip(), limit=10):
            if (msg.raw_text or "").startswith(cipher.FILE):
                raise Notice("Encrypted files found without their vault marker. Restore the original marker in Saved Messages before continuing.")
        async for msg in self.client.iter_messages("me", search=layout.PREFIX.strip(), limit=10):
            if (msg.raw_text or "").startswith(layout.PREFIX) and not msg.fwd_from:
                raise Notice("Encrypted folders found. Restore the original vault marker in Saved Messages.")
        self.phase = "create"

    def item(self, msg):
        data = cipher.metadata(self.key, msg.raw_text)
        parent = data.get("parent", 0)
        if type(parent) is not int or parent < 0:
            raise ValueError()
        item = dict(id=msg.id, name=data["name"], size=data["size"],
                    date=msg.date.isoformat(), parent=parent)
        for field in ("created", "modified"):
            if type(data.get(field)) is int and 0 < data[field] < 8640000000000000:
                item[field] = data[field]
        return item

    async def refresh(self):
        found = {}
        tree = Layout()
        unreadable = 0
        async for msg in self.client.iter_messages("me", search=cipher.FILE.strip(), limit=None):
            if not msg.document or not (msg.raw_text or "").startswith(cipher.FILE):
                continue
            try:
                found[msg.id] = self.item(msg)
                tree.file_parents[msg.id] = found[msg.id]["parent"]
            except (ValueError, KeyError, TypeError, InvalidTag):
                unreadable += 1
        records = []
        async for msg in self.client.iter_messages("me", search=layout.PREFIX.strip(), limit=None):
            if not msg.fwd_from and not msg.document and (msg.raw_text or "").startswith(layout.PREFIX):
                records.append(msg)
        for msg in sorted(records, key=lambda record: record.id):
            try:
                tree.replay(msg, layout.decode(self.key, msg.raw_text))
            except (Notice, InvalidTag, KeyError, TypeError, ValueError, AttributeError):
                unreadable += 1
        # If a folder record was deleted, keep its files accessible at the root.
        for mid, parent in tree.file_parents.items():
            if parent and parent not in tree.folders:
                tree.file_parents[mid] = 0
                unreadable += 1
        self.files, self.layout = found, tree
        if unreadable:
            return f"{unreadable} vault records could not be restored. Check Saved Messages."
        return "File list refreshed."

    def contents(self):
        owners = self.layout.branches()
        trash = {}
        for target, (_, deleted) in self.layout.trash.items():
            trash[target] = dict(id=target, name=self.layout.folders[target]["name"],
                                 deleted=deleted, size=0, subfolders=0, count=0)
        signatures = {target: hashlib.sha256() for target in trash}
        folders, files = [], []
        for fid, folder in self.layout.folders.items():
            owner = owners.get(fid)
            if owner is None:
                folders.append(folder)
            else:
                signatures[owner].update(json.dumps(folder, sort_keys=True).encode())
                trash[owner]["subfolders"] += int(fid != owner)
        for mid, source in sorted(self.files.items(), reverse=True):
            item = dict(source, parent=self.layout.file_parents[mid])
            owner = owners.get(item["parent"])
            if owner is None:
                files.append(item)
            else:
                signatures[owner].update(json.dumps(item, sort_keys=True).encode())
                trash[owner]["count"] += 1
                trash[owner]["size"] += source["size"]
        for target, entry in trash.items():
            entry["revision"] = signatures[target].hexdigest()
        return files, folders, list(reversed(list(trash.values())))

    async def restore(self, target):
        if target not in self.layout.trash:
            raise Notice("This folder is no longer in Trash.")
        parent = self.layout.trash[target][0]
        if parent not in self.layout.folders or self.layout.hidden(parent):
            parent = 0
        name = imports.unique_folder(self.layout, parent, self.layout.folders[target]["name"])
        await self.organize("restore_folder", {"id": target, "name": name, "parent": parent})
        location = self.layout.folders[parent]["name"] if parent else "All files"
        return f"Restored {name} to {location}."

    async def purge(self, target, revision):
        # Only an explicitly confirmed, unchanged Trash entry may be purged.
        # Replay never calls Telegram's delete API.
        def unchanged():
            return any(item["id"] == target and item["revision"] == revision
                       for item in self.contents()[2])
        if not revision or not unchanged():
            raise Notice("Trash changed. Review the folder again before deleting it.")
        status = await self.paced(self.refresh)
        if not unchanged() or status != "File list refreshed.":
            raise Notice("The vault changed or has unreadable records. Review Trash before retrying.")
        owners = self.layout.branches()
        ids = [mid for mid, parent in self.layout.file_parents.items() if owners.get(parent) == target]
        # Telegram can delete a message from another dialog by ID. Recheck the
        # actual peer, document, metadata and ID of every Saved Messages file.
        if ids:
            me = await self.client.get_me()
        for start in range(0, len(ids), 100):
            block = ids[start:start+100]
            async def read_block():
                return await self.client.get_messages("me", ids=block)
            messages = await self.paced(read_block)
            if len(messages) != len(block):
                raise Notice("Some items changed. Refresh Trash before retrying.")
            for mid, msg in zip(block, messages):
                if (not msg or msg.id != mid or msg.chat_id != me.id or msg.fwd_from
                        or not msg.document or self.item(msg) != self.files[mid]):
                    raise Notice("Could not verify these files in Saved Messages. Refresh Trash.")
            await self.client.delete_messages("me", block, revoke=True)
            remaining = await self.paced(read_block)
            if len(remaining) != len(block) or any(remaining):
                raise Notice("Telegram did not confirm every deletion. Refresh Trash before retrying.")
            for mid in block:
                self.files.pop(mid)
                self.layout.file_parents.pop(mid)
            await self.inform(start + len(block), len(ids))
        await self.organize("purge_folder", {"id": target})
        return "Folder and contents permanently deleted."

    async def queue_purge(self, target, revision):
        if self.deletion_task and not self.deletion_task.done():
            raise Notice("A deletion is already running. You can keep using the vault while it finishes.")
        if not revision or not any(item["id"] == target and item["revision"] == revision
                                   for item in self.contents()[2]):
            raise Notice("Trash changed. Review the folder again before deleting it.")
        self.deletion_status = "Deleting encrypted files in the background…"
        async def worker():
            try:
                await self.purge(target, revision)
                self.deletion_status = "Deletion finished."
            except asyncio.CancelledError:
                self.deletion_status = "Deletion stopped. Refresh Trash before trying again."
            except Exception as error:
                self.deletion_status = str(error) or "Deletion failed. Refresh Trash before trying again."
        self.deletion_task = asyncio.create_task(worker())
        return "Deletion started in the background. You can keep using Vdrive."

    def deletion_snapshot(self):
        return self.deletion_status

    async def select_upload(self, kind, parent):
        # The native picker can run independently while the serial writer is
        # uploading. Paths stay in Python and each ticket is session-bound.
        if self.phase != "ready" or self.picking or kind not in ("upload", "upload_folder"):
            return {"error": "The file picker is unavailable."}
        selections = self.selections
        self.picking = True
        try:
            parent = self.layout.destination(int(parent))
            if kind == "upload_folder":
                if not self.choose_folders:
                    return {"error": "Drop folders from Finder instead."}
                selected = await asyncio.to_thread(self.choose_folders)
            else:
                selected = await asyncio.to_thread(self.choose, None)
            if not selected or selections is not self.selections:
                return {}
            ticket = os.urandom(20).hex()
            selections[ticket] = (kind, parent, selected)
            return {"ticket": ticket}
        except Exception:
            return {"error": "Couldn’t open the picker. Drop files or folders from Finder."}
        finally:
            self.picking = False

    async def inform(self, index, total):
        if self.progress:
            try:
                await asyncio.to_thread(self.progress, index, total)
            except Exception:
                pass

    async def paced(self, send, index=0, total=0):
        # Retry only explicit Telegram rate limits, never ambiguous timeouts.
        for attempt in range(3):
            try:
                return await send()
            except errors.FloodWaitError as err:
                if err.seconds > 60 or attempt == 2:
                    raise
                await self.inform(-max(1, err.seconds), 0)
                await asyncio.sleep(max(1, err.seconds))
                await self.inform(index, total)

    async def organize(self, op, args, return_id=False):
        change = self.layout.prepare(op, args)
        inverse = None
        if not return_id and not getattr(self, "replaying_history", False):
            target = change.get("id")
            if op == "rename":
                inverse = {"op": "rename", "id": target, "name": self.layout.folders[target]["name"]}
            elif op in ("move_folder", "move_file"):
                source = self.layout.folders.get(target) if op == "move_folder" else None
                inverse = {"op": op, "id": target, "parent": source["parent"] if source else self.layout.file_parents[target]}
            elif op == "trash_folder":
                folder = self.layout.folders[target]
                inverse = {"op": "restore_folder", "id": target, "name": folder["name"], "parent": folder["parent"]}
            elif op == "restore_folder":
                inverse = {"op": "trash_folder", "id": target}
        text = layout.encode(self.key, change)
        async def commit():
            return await self.client.send_message("me", text, parse_mode=None)
        msg = await self.paced(commit) if return_id or op == "purge_folder" else await commit()
        self.layout.apply(msg, change)
        if inverse is not None:
            self.undo_stack.append({"forward": change, "inverse": inverse})
            self.redo_stack.clear()
        if return_id:
            return msg.id
        return {"mkdir": "Folder created.", "rename": "Folder renamed.",
                "move_folder": "Folder moved.", "move_file": "File moved.",
                "trash_folder": "Folder moved to Trash.", "restore_folder": "Folder restored.",
                "purge_folder": "Folder permanently deleted.", "remove_folder": "Empty folder removed."}[op]

    async def history_action(self, undo):
        source, destination = (self.undo_stack, self.redo_stack) if undo else (self.redo_stack, self.undo_stack)
        if not source:
            raise Notice("Nothing to undo." if undo else "Nothing to redo.")
        record = source.pop()
        change = record["inverse"] if undo else record["forward"]
        self.replaying_history = True
        try:
            await self.organize(change["op"], change)
        finally:
            self.replaying_history = False
        destination.append(record)
        return "Undid the last change." if undo else "Redid the last change."

    async def send_encrypted(self, path, caption, index=0, total=0):
        previous = 0
        def report(done, size):
            nonlocal previous
            now = asyncio.get_running_loop().time()
            if self.byte_progress and size and now - previous >= .25:
                previous = now
                self.byte_progress(index, total, min(100, int(100*done/size)))

        async def send():
            return await self.client.send_file("me", str(path), caption=caption, parse_mode=None,
                                               force_document=True, allow_cache=False,
                                               progress_callback=report if self.byte_progress else None)
        msg = await self.paced(send, index, total)
        self.files[msg.id] = self.item(msg)
        self.layout.file_parents[msg.id] = self.files[msg.id]["parent"]
        if self.transfer_ids is not None:
            self.transfer_ids.append(msg.id)
        return "Encrypted and sent to Saved Messages."

    def check_size(self, size):
        if size < 0 or size + 16 > self.limit:
            raise SizeLimit("This file exceeds Telegram’s limit including 16 bytes for encryption.")

    async def import_folder(self, parent, name):
        name = imports.unique_folder(self.layout, parent, name)
        folder = await self.organize("mkdir", {"parent": parent, "name": name}, return_id=True)
        if self.transfer_ids is not None:
            self.transfer_ids.append(folder)
        return folder

    async def upload(self, parent, folders=False, ticket=None):
        self.cancel_requested = False
        self.stop_requested = False
        self.pause_requested = False
        self.transfer_ids = []
        if ticket is not None:
            order = self.selections.pop(ticket, None)
            if not order or order[:2] != ("upload_folder" if folders else "upload", parent):
                raise Notice("Selection expired. Choose the files again.")
            selected = order[2]
        elif folders:
            if self.choose_folders is None:
                raise Notice("Folder selection unavailable. Drag the folder into Vdrive.")
            selected = await asyncio.to_thread(self.choose_folders)
        else:
            selected = await asyncio.to_thread(self.choose, None)
        if not selected:
            return ""
        roots = selected if isinstance(selected, (list, tuple)) else [selected]
        items, skipped = await asyncio.to_thread(imports.scan, roots, self.limit)
        ids = {-1: parent}
        nfiles = ndirs = 0
        last_update = 0
        loop = asyncio.get_running_loop()
        for i, item in enumerate(items):
            while self.pause_requested and not self.cancel_requested:
                await asyncio.sleep(.1)
            if self.cancel_requested:
                ids_to_remove = list(self.transfer_ids)
                if ids_to_remove:
                    await self.client.delete_messages("me", ids_to_remove, revoke=True)
                    for mid in ids_to_remove:
                        self.files.pop(mid, None)
                        self.layout.file_parents.pop(mid, None)
                self.transfer_ids = []
                self.cancel_requested = False
                return "Upload cancelled. Nothing from this upload was kept."
            if self.stop_requested:
                self.stop_requested = False
                self.transfer_ids = []
                return imports.summary(nfiles, ndirs, skipped) + " Upload stopped."
            if self.progress and len(items) > 1 and (i + 1 == len(items) or loop.time() - last_update > .15):
                last_update = loop.time()
                try:
                    await asyncio.to_thread(self.progress, i + 1, len(items))
                except Exception:
                    pass  # A closed progress view must not invalidate a committed upload.
            destination = ids[item.parent]
            if item.directory:
                ids[i] = await asyncio.wait_for(self.import_folder(destination, item.path.name), 120)
                ndirs += 1
                continue
            with tempfile.TemporaryDirectory() as tmp:
                obj = Path(tmp) / (os.urandom(14).hex() + ".vd")
                try:
                    caption = await asyncio.to_thread(cipher.encrypt, self.key, item.path, obj,
                                                      destination, item.size)
                except (ValueError, OSError):
                    skipped.append(f"{item.path.name} (unreadable or changed)")
                    continue
                await asyncio.wait_for(self.send_encrypted(obj, caption, i+1, len(items)), 7200)
                nfiles += 1
        message = imports.summary(nfiles, ndirs, skipped)
        if skipped:
            raise Notice(message)
        return message

    async def receive_drop(self, op, args):
        if op == "drop_start":
            parent = self.layout.destination(int(args.get("parent", 0)))
            size = int(args["size"])
            self.check_size(size)
            self.cancel_drop()
            self.drop = DroppedFile(self.key, args["name"], size, parent, args.get("modified"))
            return ""
        if not self.drop or args.get("token") != self.drop.token:
            raise Notice("Transfer expired. Drop the file again.")
        if op == "drop_part":
            try:
                self.drop.append(int(args["offset"]), args["data"])
            except Exception:
                self.cancel_drop()
                raise
            return ""
        drop, self.drop = self.drop, None
        try:
            if op == "drop_finish":
                return await self.send_encrypted(drop.path, drop.writer.finish())
            return "Upload cancelled."
        finally:
            drop.close()

    async def download(self, mid):
        if mid not in self.files or self.layout.hidden(self.layout.file_parents[mid]):
            raise Notice("Refresh the file list first.")
        msg = await self.client.get_messages("me", ids=mid)
        if not msg or not msg.document or self.item(msg) != self.files[mid]:
            raise Notice("This message has changed. Refresh the file list.")
        target = await asyncio.to_thread(self.choose, self.files[mid]["name"])
        if not target:
            return ""
        if target.exists():
            raise Notice("Choose a new name. Existing files are never overwritten.")
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "download.vd"
            await self.client.download_media(msg, file=str(path))
            await asyncio.to_thread(cipher.decrypt, self.key, msg.raw_text, path, target)
        return "File verified and saved."

    async def share(self, mid, username):
        username = str(username or "").strip().lstrip("@").strip()
        if not re.fullmatch(r"[A-Za-z0-9_]{5,32}", username):
            raise Notice("Enter a Telegram username, for example @alex.")
        if mid not in self.files or self.layout.hidden(self.layout.file_parents[mid]):
            raise Notice("Refresh the file list first.")
        msg = await self.client.get_messages("me", ids=mid)
        me = await self.client.get_me()
        if (not msg or msg.id != mid or msg.chat_id != me.id or msg.fwd_from
                or not msg.document or self.item(msg) != self.files[mid]):
            raise Notice("This message changed. Refresh the file list before sharing it.")
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "shared.vd"
            await self.client.download_media(msg, file=str(path))
            await self.paced(lambda: self.client.send_file(
                username, str(path), caption=msg.raw_text, parse_mode=None,
                force_document=True, allow_cache=False))
        return f"Encrypted copy sent to @{username}. Share the vault passphrase separately."

    async def copy_file(self, mid, parent):
        parent = self.layout.destination(int(parent))
        if mid not in self.files or self.layout.hidden(self.layout.file_parents[mid]):
            raise Notice("Refresh the file list first.")
        msg = await self.client.get_messages("me", ids=mid)
        me = await self.client.get_me()
        if (not msg or msg.id != mid or msg.chat_id != me.id or msg.fwd_from
                or not msg.document or self.item(msg) != self.files[mid]):
            raise Notice("This message changed. Refresh the file list before copying it.")
        data = cipher.metadata(self.key, msg.raw_text)
        data["parent"] = parent
        caption = cipher.FILE + cipher.seal(self.key, json.dumps(data, ensure_ascii=False).encode(), cipher.FILE.encode())
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "copy.vd"
            await self.client.download_media(msg, file=str(path))
            await self.paced(lambda: self.client.send_file("me", str(path), caption=caption,
                parse_mode=None, force_document=True, allow_cache=False))
        await self.refresh()
        return "Encrypted copy created."

    async def act(self, op, args):
        if op == "cancel_transfer" and self.phase == "ready":
            self.cancel_requested = True
            self.cancel_drop()
            return "Upload cancellation requested. Cleaning up this upload…"
        if op == "stop_transfer" and self.phase == "ready":
            self.stop_requested = True
            return "Upload will stop after the current encrypted item."
        if op == "pause_transfer" and self.phase == "ready":
            self.pause_requested = not self.pause_requested
            return "Upload paused." if self.pause_requested else "Upload resumed."
        if op == "cancel_deletion" and self.phase == "ready":
            if self.deletion_task and not self.deletion_task.done():
                self.deletion_task.cancel()
                self.deletion_status = "Deletion cancelled. Refresh Trash to review the remaining encrypted files."
                return self.deletion_status
            return "No deletion is running."
        if op == "undo" and self.phase == "ready":
            return await self.history_action(True)
        if op == "redo" and self.phase == "ready":
            return await self.history_action(False)
        if op == "logout":
            await self.close(logout=True)
            return "Signed out."
        if op == "resume" and self.phase == "resume":
            password = args.get("passphrase", "")
            if len(password) < 12:
                raise Notice("Use your Vdrive vault passphrase.")
            try:
                saved = await asyncio.to_thread(session_store.load, password)
                self.client = TelegramClient(StringSession(saved["session"]), int(saved["api_id"]), saved["api_hash"],
                                             receive_updates=False, flood_sleep_threshold=0,
                                             connection_retries=2, request_retries=2, device_model="Vdrive Desktop")
                await self.client.connect()
                if not await self.client.is_user_authorized():
                    session_store.remove()
                    raise Notice("Telegram session expired. Sign in again.")
                self.phone = saved.get("phone", "")
                self.marker = saved["marker"]
                self.key = await asyncio.to_thread(cipher.unlock, password, self.marker)
                await self.signed_in()
                if self.phase != "unlock":
                    raise Notice("Saved vault state is incomplete. Sign in again.")
                self.phase = "ready"
                return await self.refresh()
            except Notice:
                if self.client:
                    await self.client.disconnect()
                    self.client = None
                self.reset()
                raise
            except Exception:
                if self.client:
                    await self.client.disconnect()
                    self.client = None
                raise Notice("Vault passphrase or saved Telegram session is invalid.")
        if op == "connect" and self.phase == "login":
            phone = re.sub(r"[ ()-]", "", args.get("phone", "").strip())
            api_hash = args.get("hash", "").strip()
            api_id = args.get("id", "").strip()
            if not (re.fullmatch(r"\+[1-9]\d{6,14}", phone) and
                    re.fullmatch("[0-9a-fA-F]{32}", api_hash) and
                    re.fullmatch("[1-9][0-9]{0,9}", api_id)):
                raise Notice("Check your API ID, API hash and phone number with country code.")
            if self.client:
                await self.client.disconnect()
            self.client = TelegramClient(MemorySession(), int(api_id), api_hash,
                                         receive_updates=False, flood_sleep_threshold=0,
                                         connection_retries=2, request_retries=2, device_model="Vdrive Desktop")
            await self.client.connect()
            self.phone = phone
            sent = await self.client.send_code_request(phone)
            self.code_hash = sent.phone_code_hash
            self.phase = "code"
            return "Enter the sign-in code Telegram sent you."
        if op == "verify" and self.phase == "code":
            try:
                await self.client.sign_in(self.phone, args["code"].strip(), phone_code_hash=self.code_hash)
            except errors.SessionPasswordNeededError:
                self.phase = "two"
                return "Your Telegram account has two-step verification enabled."
            await self.signed_in()
        elif op == "verify" and self.phase == "two":
            await self.client.sign_in(password=args["two"])
            await self.signed_in()
        elif op == "check" and self.phase == "check":
            await self.check()
        elif op == "unlock" and self.phase in ("create", "unlock"):
            password = args["passphrase"]
            if len(password) < 12:
                raise Notice("Use a vault passphrase of at least 12 characters.")
            if self.phase == "create":
                if password != args["confirm"]:
                    raise Notice("The vault passphrases do not match.")
                self.phase = "check"
                await self.check()
                if self.phase != "create":
                    raise Notice("An existing vault was found. Unlock it instead.")
                key, marker = await asyncio.to_thread(cipher.new_marker, password)
                self.phase = "check"
                await self.client.send_message("me", marker, parse_mode=None)
                self.key, self.marker = key, marker
            else:
                self.key = await asyncio.to_thread(cipher.unlock, password, self.marker)
            self.phase = "ready"
            await asyncio.to_thread(self.save_session, password)
            return await self.refresh()
        elif op == "lock" and self.phase == "ready":
            self.clear_files()
            self.key = None
            self.phase = "unlock"
        elif self.phase == "ready" and op == "refresh":
            return await self.refresh()
        elif self.phase == "ready" and op in ("upload", "upload_folder"):
            return await self.upload(self.layout.destination(int(args.get("parent", 0))), op == "upload_folder", args.get("ticket"))
        elif self.phase == "ready" and op == "import_folder":
            return await self.import_folder(self.layout.destination(int(args["parent"])), args["name"])
        elif self.phase == "ready" and op == "snapshot":
            return ""
        elif self.phase == "ready" and op == "restore_folder":
            return await self.restore(int(args["id"]))
        elif self.phase == "ready" and op == "purge_folder":
            return await self.queue_purge(int(args["id"]), args.get("revision"))
        elif self.phase == "ready" and op == "deletion_status":
            return self.deletion_snapshot()
        elif self.phase == "ready" and op in ("trash_folder", "mkdir", "rename", "move_folder", "move_file", "remove_folder"):
            return await self.organize(op, args)
        elif self.phase == "ready" and op in ("drop_start", "drop_part", "drop_finish", "drop_cancel"):
            return await self.receive_drop(op, args)
        elif self.phase == "ready" and op == "download":
            return await self.download(int(args["mid"]))
        elif self.phase == "ready" and op == "share":
            return await self.share(int(args["mid"]), args.get("username", ""))
        elif self.phase == "ready" and op == "copy_file":
            return await self.copy_file(int(args["mid"]), int(args.get("parent", 0)))
        else:
            raise Notice("Action unavailable. Check your sign-in state.")
        return ""

    async def request(self, op, args):
        ok = False
        reason = None
        try:
            timeout = None if op in ("upload", "upload_folder") else 7200 if op in ("download", "drop_finish", "copy_file") else 120
            text = await asyncio.wait_for(self.act(op, args), timeout)
            ok = True
            if op == "import_folder":
                return dict(ok=True, folder=text)
            if op == "drop_finish" and args.get("compact") == "1":
                return dict(ok=True, uploaded=True)
            if op in ("drop_start", "drop_part"):
                return dict(ok=True, token=self.drop.token)
        except SizeLimit as error:
            reason = "size"
            text = str(error)
        except Notice as error:
            text = str(error)
        except errors.FloodWaitError as error:
            text = f"Telegram asks you to wait {error.seconds} seconds."
        except (errors.PhoneCodeInvalidError, errors.PasswordHashInvalidError):
            text = "Incorrect verification code or Telegram password."
        except errors.PhoneCodeExpiredError:
            text = "Code expired. Go back and sign in again."
        except errors.RPCError as error:
            text = "Telegram declined the request (" + type(error).__name__ + ")."
        except (InvalidTag, ValueError):
            text = "Check the passphrase or file integrity."
        except (OSError, asyncio.TimeoutError):
            text = "Check your connection, free disk space and folder permissions. Refresh before retrying."
        except Exception:
            text = "Action failed. Refresh or sign in again."
        if not ok and op == "purge_folder":
            text += " Check Trash after refreshing. Any completed deletions are permanent."
        files, folders, trash = self.contents()
        return dict(ok=ok, phase=self.phase, message=text, reason=reason, files=files,
                    folders=folders, trash=trash, profile=self.profile)
