"""Finder selections stay native. The web view cannot request arbitrary paths."""
import os
import stat
from pathlib import Path
from typing import NamedTuple

from layout import Notice, folder_name


class Item(NamedTuple):
    path: Path
    parent: int
    directory: bool
    size: int


def scan(roots, limit):
    """Take a metadata snapshot before any Telegram writes. Parents precede children."""
    # macOS aliases /tmp and /var to /private. Canonicalize the enclosing
    # directory once without dereferencing a selected symbolic link.
    pending = [(path.parent.resolve() / path.name, -1) for path in map(Path, reversed(roots))]
    items = []
    skipped = []
    while pending:
        path, parent = pending.pop()
        try:
            info = path.lstat()
            if stat.S_ISDIR(info.st_mode):
                folder_name(path.name)
                with os.scandir(path) as entries:
                    children = sorted((Path(entry.path) for entry in entries), reverse=True)
                index = len(items)
                items.append(Item(path, parent, True, 0))
                pending.extend((entry, index) for entry in children)
            elif not stat.S_ISREG(info.st_mode):
                skipped.append(f"{path.name} (link or special file)")
            elif info.st_size + 16 > limit:
                skipped.append(f"{path.name} (over Telegram’s size limit)")
            elif not os.access(path, os.R_OK):
                skipped.append(f"{path.name} (no read access)")
            else:
                items.append(Item(path, parent, False, info.st_size))
        except (OSError, Notice) as error:
            reason = str(error) if isinstance(error, Notice) else "no read access"
            skipped.append(f"{path.name} ({reason})")
    return items, skipped


def unique_folder(tree, parent, requested):
    base = folder_name(requested)
    taken = {folder["name"].casefold() for folder in tree.folders.values() if folder["parent"] == parent and folder["id"] not in tree.trash}
    name = base
    counter = 1
    while name.casefold() in taken:
        counter += 1
        suffix = f" ({counter})"
        name = base[:255-len(suffix)] + suffix
    return name


def summary(files, folders, skipped):
    counts = []
    for n, kind in ((files, "file"), (folders, "folder")):
        if n:
            counts.append(f"{n} {kind}" + ("s" if n != 1 else ""))
    message = " and ".join(counts) + " uploaded." if counts else "Nothing uploaded."
    if skipped:
        message += f" Skipped {len(skipped)}. " + " · ".join(skipped[:3])
    return message
