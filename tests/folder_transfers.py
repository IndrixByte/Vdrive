import base64
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import AsyncMock, patch

from services import Fake, Vault, cipher
import layout


class FolderTransfers(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.source = self.root / "Legacy.txt"
        self.source.write_bytes(b"test content")
        self.vault = Vault(lambda name: self.root / "download" if name else self.source)
        self.chat = Fake()
        self.password = "only a test passphrase"
        self.vault.client = self.chat
        self.vault.key, self.vault.marker = cipher.new_marker(self.password)
        await self.chat.send_message("me", self.vault.marker)
        self.vault.phase = "ready"
        self.addAsyncCleanup(self.vault.close)

    async def call(self, op, success=True, **args):
        result = await self.vault.request(op, args)
        self.assertEqual(result["ok"], success, result)
        return result

    async def mkdir(self, name, parent=0):
        result = await self.call("mkdir", name=name, parent=parent)
        return result["folders"][-1]["id"]

    async def test_legacy_file_and_nested_folders(self):
        result = await self.call("upload")
        file = result["files"][0]
        original = self.chat.msgs[1]
        self.assertNotIn("parent", cipher.metadata(self.vault.key, original.raw_text))
        folder = await self.mkdir("Work contracts")
        child = await self.mkdir("Draft copy", folder)
        await self.call("move_file", id=file["id"], parent=child)
        await self.call("move_folder", False, id=folder, parent=child)
        await self.call("remove_folder", False, id=child)
        await self.call("remove_folder", False, id=folder)
        await self.call("rename", id=folder, name="Annual projects")
        await self.call("mkdir", False, name="annual PROJECTS")
        for message in self.chat.msgs:
            for name in ("Annual projects", "Draft copy", "Work contracts", file["name"]):
                self.assertNotIn(name, message.raw_text)
        self.assertEqual(sum(bool(m.document) for m in self.chat.msgs), 1)
        self.assertEqual(self.chat.reads, 0)
        locked = await self.call("lock")
        self.assertEqual((locked["folders"], locked["files"]), ([], []))
        restored = await self.call("unlock", passphrase=self.password)
        self.assertEqual(restored["folders"][0]["name"], "Annual projects")
        self.assertEqual(restored["files"][0]["parent"], child)
        await self.call("download", mid=file["id"])
        self.assertEqual((self.root / "download").read_bytes(), self.source.read_bytes())
        await self.call("move_file", id=file["id"], parent=0)
        await self.call("remove_folder", id=child)
        await self.call("remove_folder", id=folder)
        restored = await self.call("refresh")
        self.assertEqual(restored["folders"], [])
        self.assertEqual(restored["files"][0]["parent"], 0)

    async def test_corruption_and_failed_writes(self):
        with patch.object(self.chat, "send_message", AsyncMock(side_effect=OSError)):
            await self.call("mkdir", False, name="Should not persist")
        self.assertEqual(self.vault.layout.folders, {})
        parent = await self.mkdir("Résumé")
        await self.call("upload", parent=parent)
        self.chat.msgs[1].raw_text = layout.PREFIX + "broken"
        result = await self.call("refresh")
        self.assertIn("could not be restored", result["message"])
        self.assertEqual(result["files"][0]["parent"], 0)
        self.assertEqual(result["folders"], [])
        await self.call("drop_start", False, name="a.txt", size=1, parent=parent)

    async def test_cancel_replay_incomplete_and_lock(self):
        async def start():
            result = await self.call("drop_start", name="drop.txt", size=7)
            return result["token"], self.vault.drop.path

        part = base64.b64encode(b"abc").decode()
        await self.call("drop_start", False, name="big", size=self.vault.limit)
        token, path = await start()
        await self.call("drop_part", token=token, data=part, offset=0)
        await self.call("drop_part", False, token=token, data=part, offset=0)
        self.assertFalse(path.exists())
        token, path = await start()
        await self.call("drop_finish", False, token=token)
        self.assertFalse(path.exists())
        token, path = await start()
        await self.call("drop_cancel", token=token)
        self.assertFalse(path.exists())
        token, path = await start()
        await self.call("lock")
        self.assertFalse(path.exists())
        await self.call("drop_finish", False, token=token)
        self.assertEqual(len(self.chat.msgs), 1)


if __name__ == "__main__":
    unittest.main()
