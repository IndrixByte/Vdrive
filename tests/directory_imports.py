import os
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from services import Fake, Vault, cipher
import imports


class DirectoryImport(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.folder = self.root / "Demo 📁"
        self.folder.mkdir()
        self.password = "a test password for folders"
        self.updates = []
        self.v = Vault(lambda name: self.root / 'restored' if name else (),
                       lambda: [self.folder], lambda i, n:self.updates.append((i,n)))
        self.v.client = Fake()
        self.v.key, self.v.marker = cipher.new_marker(self.password)
        await self.v.client.send_message("me", self.v.marker)
        self.v.phase = "ready"
        self.addAsyncCleanup(self.v.close)

    async def test_recursive_and_authenticated(self):
        payloads = {
            ".hidden": b"secret", "Deep/Deeper/emoji 🎵.custom_ext": os.urandom(2*cipher.BLOCK+12),
            "empty": b"", "Deep/README": b"hello", "Example.app/Contents/Info.plist": b"abc",
            "compressed.zip": b"test", "no extension": bytes(range(256)), "movie.MKV": b"video",
        }
        for name, data in payloads.items():
            obj = self.folder / name
            obj.parent.mkdir(parents=True,exist_ok=True)
            obj.write_bytes(data)
        (self.folder / "empty folder").mkdir()
        r = await self.v.request("mkdir",dict(name="Existing"))
        folder = r["folders"][0]["id"]
        r = await self.v.request("upload_folder", dict(parent=folder))
        self.assertTrue(r['ok'],r)
        self.assertEqual(len(r['folders']),7)
        self.assertEqual(len(r['files']),len(payloads))
        self.assertEqual(self.updates[-1],(14,14))
        await self.v.request("lock",{})
        r=await self.v.request("unlock",dict(passphrase=self.password))
        paths={0:""}
        for f in r["folders"]:
            paths[f['id']]=paths[f['parent']]+f['name']+"/"
        prefix="Existing/Demo 📁/"
        self.assertIn(prefix+'empty folder/',paths.values())
        for f in r['files']:
            name=(paths[f["parent"]]+f["name"]).removeprefix(prefix)
            response=await self.v.request("download",dict(mid=f['id']))
            self.assertTrue(response["ok"])
            self.assertEqual((self.root/'restored').read_bytes(), payloads[name])
            (self.root/'restored').unlink()
        self.assertFalse(any('hidden' in msg.raw_text or 'Deeper' in msg.raw_text for msg in self.v.client.msgs))
        r=await self.v.request("upload_folder",dict(parent=folder))
        self.assertTrue(r["ok"])
        self.assertIn("Demo 📁 (2)", [f["name"] for f in r["folders"]])

    async def test_partial_skip_and_multiple_select(self):
        (self.folder/"normal").write_bytes(b"x")
        (self.folder/"big.bin").write_bytes(b"123456789")
        outside=self.root/'outside'
        outside.write_bytes(b"abc")
        (self.folder/"link").symlink_to(outside)
        (self.folder/"loop").symlink_to(self.folder, target_is_directory=True)
        os.mkfifo(self.folder/"fifo")
        self.v.limit=20
        r=await self.v.request("upload_folder",{})
        self.assertFalse(r['ok'])
        self.assertIn("Skipped 4.",r["message"])
        self.assertEqual([f['name'] for f in r['files']],['normal'])
        r=await self.v.request("drop_start",dict(name="big",size="9"))
        self.assertEqual(r["reason"],"size")
        self.v.choose=lambda _: (self.folder/"normal",outside)
        r=await self.v.request("upload",{})
        self.assertTrue(r['ok'])
        self.assertEqual(len(r['files']),3)
        self.v.choose_folders=lambda: ()
        self.assertEqual((await self.v.request('upload_folder',{}))['message'],'')

    async def test_swapped_link_and_empty_roots(self):
        a = self.folder/"a"
        a.write_bytes(b"123")
        outside = self.root/"outside"
        outside.write_bytes(b"abc")
        scan=imports.scan
        def swap(paths,limit):
            results=scan(paths,limit)
            a.unlink()
            a.symlink_to(outside)
            return results
        with patch.object(imports,'scan',swap):
            r=await self.v.request("upload_folder",{})
        self.assertFalse(r['ok'])
        self.assertEqual(r['files'],[])
        self.assertEqual(len(r['folders']),1)
        empty=self.root/"empty"
        empty.mkdir()
        second=self.root/"second"
        second.mkdir()
        self.v.choose_folders=lambda:(empty,second)
        r=await self.v.request("upload_folder",{})
        self.assertTrue(r['ok'])
        self.assertEqual(len(r['folders']),3)

if __name__=="__main__":
    unittest.main()
