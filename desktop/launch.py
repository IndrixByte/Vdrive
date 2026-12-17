"""Local-only UI bridge. Telegram traffic is handled by Telethon."""
import asyncio
import os
import threading
import queue
from pathlib import Path
import webview
from vault import Vault

# PyInstaller keeps bundled resources beside the frozen entry point. The
# source layout remains unchanged for the Mac app and for local development.
ROOT = Path(getattr(__import__("sys"), "_MEIPASS", Path(__file__).resolve().parent.parent))


def main():
    os.umask(0o077)
    html = (ROOT / "Vdrive-Glass.html").read_text(encoding="utf-8")
    html = html.replace('<html lang="en">', '<html lang="en" data-desktop="true">', 1)
    if 'data-desktop="true"' not in html:
        raise RuntimeError("Rebuild Vdrive-Glass.html")
    window = webview.create_window("Vdrive", html=html, width=1140, height=760,
                                    min_size=(480, 400), easy_drag=False)
    loop = asyncio.new_event_loop()
    thread = threading.Thread(target=loop.run_forever, daemon=True)
    thread.start()
    gate = threading.Lock()

    def paths(chosen):
        if isinstance(chosen, str):
            return (Path(chosen),)
        return tuple(Path(p) for p in chosen) if chosen else ()

    def choose(name):
        if not name:
            chosen = window.create_file_dialog(webview.FileDialog.OPEN, allow_multiple=True)
            return paths(chosen)
        selected = window.create_file_dialog(webview.FileDialog.SAVE, save_filename=name)
        if not selected:
            return None
        return Path(selected if isinstance(selected, str) else selected[0])

    def choose_folders():
        chosen = window.create_file_dialog(webview.FileDialog.FOLDER, allow_multiple=True)
        return paths(chosen)

    # run_js waits for WebKit. Keep a single coalesced progress notification
    # off the transfer thread, even during a modal Finder panel.
    updates = queue.Queue(maxsize=1)

    def progress(index, count, percent=-1):
        try:
            updates.put_nowait((index, count, percent))
        except queue.Full:
            try:
                updates.get_nowait()
            except queue.Empty:
                pass
            updates.put_nowait((index, count, percent))

    def publish():
        while True:
            index, count, percent = updates.get()
            try:
                window.run_js(
                    f'window.dispatchEvent(new CustomEvent("vd-import", {{detail:[{index},{count},{percent}]}}))'
                )
            except Exception:
                return

    threading.Thread(target=publish, daemon=True).start()
    vault = Vault(choose, choose_folders, progress, progress)

    def request(operation, values):
        if operation in ("cancel_transfer", "stop_transfer", "pause_transfer"):
            return asyncio.run_coroutine_threadsafe(vault.request(operation, values), loop).result()
        with gate:
            return asyncio.run_coroutine_threadsafe(vault.request(operation, values), loop).result()

    def pick(kind, parent):
        # No writer gate here. File selection never mutates the vault layout.
        return asyncio.run_coroutine_threadsafe(vault.select_upload(kind, parent), loop).result()

    window.expose(request, pick)
    try:
        webview.start(private_mode=True, debug=False)
    finally:
        try:
            asyncio.run_coroutine_threadsafe(vault.close(), loop).result(12)
        except Exception:
            pass
        loop.call_soon_threadsafe(loop.stop)
        thread.join(timeout=2)


if __name__ == "__main__":
    main()
