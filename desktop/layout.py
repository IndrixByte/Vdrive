"""Encrypted folder records in Saved Messages. Message IDs identify files and folders."""
import json
import unicodedata

import cipher

PREFIX = "VdriveLayoutV1 "


class Notice(Exception):
    pass


def folder_name(value):
    name = unicodedata.normalize("NFC", value.strip())
    if not name or name in (".", "..") or len(name) > 255:
        raise Notice("Use a folder name between 1 and 255 characters.")
    if any(char in "/\\" or ord(char) < 32 for char in name):
        raise Notice("Remove slashes or control characters from the folder name.")
    return name


def encode(key, change):
    body = json.dumps(change, ensure_ascii=False, separators=(",", ":")).encode()
    return PREFIX + cipher.seal(key, body, PREFIX.encode())


def decode(key, text):
    data = json.loads(cipher.unseal(key, text[len(PREFIX):], PREFIX.encode()))
    if not isinstance(data, dict):
        raise ValueError()
    return data


class Layout:
    def __init__(self):
        self.folders = {}
        self.file_parents = {}
        # Trashed roots are detached, so trashing a parent later doesn't also
        # hide or purge a child the user already moved to Trash separately.
        self.trash = {}

    def hidden(self, folder):
        if not self.trash:
            return False
        while folder in self.folders:
            if folder in self.trash:
                return True
            folder = self.folders[folder]["parent"]
        return False

    def branches(self):
        if not self.trash:
            return {}
        children = {}
        for folder in self.folders.values():
            children.setdefault(folder["parent"], []).append(folder["id"])
        owners = dict(zip(self.trash, self.trash))
        pending = list(owners)
        while pending:
            parent = pending.pop()
            for child in children.get(parent, ()):
                owners[child] = owners[parent]
                pending.append(child)
        return owners


    def destination(self, parent):
        if parent and (parent not in self.folders or self.hidden(parent)):
            raise Notice("This folder is unavailable. Refresh and choose a folder again.")
        return parent

    def check_name(self, name, parent, exclude=0):
        if any(folder["id"] != exclude and folder["id"] not in self.trash and folder["parent"] == parent
               and folder["name"].casefold() == name.casefold()
               for folder in self.folders.values()):
            raise Notice("A folder with this name already exists here.")

    def validate(self, change):
        op = change["op"]
        target = change.get("id", 0)
        parent = self.destination(change.get("parent", 0))
        if op == "mkdir":
            self.check_name(change["name"], parent)
            return
        if op == "move_file":
            if target not in self.file_parents or self.hidden(self.file_parents[target]):
                raise Notice("This file is unavailable. Refresh the vault.")
            return
        folder = self.folders.get(target)
        if not folder:
            raise Notice("This folder is unavailable. Refresh the vault.")
        if op in ("restore_folder", "purge_folder"):
            if target not in self.trash:
                raise Notice("This folder is no longer in Trash. Refresh the vault.")
            if op == "restore_folder":
                self.check_name(change["name"], parent, target)
            else:
                owners = self.branches()
                if any(owners.get(p) == target for p in self.file_parents.values()):
                    raise Notice("There are still files in this folder. Refresh Trash before retrying.")
            return
        if self.hidden(target):
            raise Notice("Restore this folder before making changes.")
        if op == "trash_folder":
            return
        if op == "rename":
            self.check_name(change["name"], folder["parent"], target)
        elif op == "move_folder":
            ancestor = parent
            while ancestor:
                if ancestor == target:
                    raise Notice("Choose a destination outside this folder.")
                ancestor = self.folders[ancestor]["parent"]
            self.check_name(folder["name"], parent, target)
        elif op == "remove_folder":
            if target in self.file_parents.values() or any(
                    child["parent"] == target for child in self.folders.values()):
                raise Notice("Move all files and subfolders out before removing this folder.")
        else:
            raise Notice("Unknown folder action.")

    def prepare(self, op, args):
        change = {"op": op}
        if op != "mkdir":
            change["id"] = int(args["id"])
        if op in ("mkdir", "rename", "restore_folder"):
            change["name"] = folder_name(args["name"])
        if op in ("mkdir", "move_folder", "move_file", "restore_folder"):
            change["parent"] = int(args.get("parent", 0))
        self.validate(change)
        return change

    def apply(self, msg, change):
        # Replay in message order. New changes go through the same validation
        # before sending, and are only applied once Telegram acknowledges them.
        op = change["op"]
        target = change.get("id")
        if op == "mkdir":
            self.folders[msg.id] = dict(id=msg.id, name=change["name"],
                                        parent=change["parent"], date=msg.date.isoformat())
        elif op == "rename":
            self.folders[target]["name"] = change["name"]
        elif op == "move_folder":
            self.folders[target]["parent"] = change["parent"]
        elif op == "move_file":
            self.file_parents[target] = change["parent"]
        elif op == "trash_folder":
            folder = self.folders[target]
            self.trash[target] = (folder["parent"], msg.date.isoformat())
            folder["parent"] = 0
        elif op == "restore_folder":
            del self.trash[target]
            self.folders[target].update(parent=change["parent"], name=change["name"])
        elif op == "purge_folder":
            for fid, owner in self.branches().items():
                if owner == target:
                    del self.folders[fid]
            del self.trash[target]
        elif op == "remove_folder":
            del self.folders[target]

    def replay(self, msg, data):
        # Deleting a backing document in Telegram makes its old moves obsolete.
        if data.get("op") == "move_file" and data.get("id") not in self.file_parents:
            return
        self.apply(msg, self.prepare(data["op"], data))
