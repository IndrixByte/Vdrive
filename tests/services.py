import asyncio
import sqlite3
import sys
import unittest
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace
from tempfile import TemporaryDirectory
from unittest.mock import patch

root = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(root / "desktop"), str(root / "bot")]
from bot import Bot
from vault import Vault, errors
import cipher
from cryptography.exceptions import InvalidTag


class Chat(unittest.TestCase):
    def test_permissions(self):
        calls = []
        db = sqlite3.connect(":memory:")
        bot = Bot(db, {10, 20}, lambda method,**args:calls.append((method,args)))

        def send(uid, text="", **kw):
            bot.handle({"from":{"id":uid},"chat":{"id":uid,"type":"private"},
                        "message_id":8,"text":text,**kw})

        doc = {"file_id":"ref","file_name":"receipt.pdf","file_size":80}
        send(13,document=doc)
        send(10,document=doc,chat={"type":"group","id":-5})
        self.assertFalse(calls)
        send(10,document=doc)
        send(10,document=doc)
        send(20,"/get 1")
        send(20,"/forget 1")
        send(20,"/list")
        self.assertNotIn("receipt",str(calls[-3:]))
        send(10,"/find receipt")
        self.assertIn("receipt.pdf",calls[-1][1]["text"])
        send(10,"/get 1")
        self.assertEqual(calls[-1],("sendDocument",dict(chat_id=10,document="ref")))
        send(10,"/stats")
        self.assertIn("80 known bytes",calls[-1][1]["text"])
        send(10,"/forget 1")
        self.assertEqual(db.execute("select count(*) from files").fetchone()[0],0)
        db.close()


class Fake:
    def __init__(self,*args,**kw):
        self.msgs=[]
        self.reads=0

    async def connect(self): pass
    def is_connected(self): return False
    async def disconnect(self): pass
    async def log_out(self): return True
    async def send_code_request(self,phone):return SimpleNamespace(phone_code_hash="hash")
    async def sign_in(self,*args,**kw):
        if "password" not in kw: raise errors.SessionPasswordNeededError(None)
    async def get_me(self):return SimpleNamespace(premium=False)
    async def iter_messages(self,peer,search,limit):
        assert peer=="me"
        for msg in self.msgs:
            if search in msg.raw_text: yield msg
    async def send_message(self,peer,text,**kw):
        assert peer
        msg=SimpleNamespace(raw_text=text,id=len(self.msgs)+1,out=True,fwd_from=None,chat_id=789,
                            date=datetime.now(timezone.utc),document=None)
        self.msgs.append(msg)
        return msg
    async def send_file(self,peer,path,caption,**kw):
        msg=await self.send_message(peer,caption)
        msg.document=Path(path).read_bytes()
        return msg
    async def get_messages(self,peer,ids):return self.msgs[ids-1]
    async def download_media(self,msg,file):
        self.reads+=1
        Path(file).write_bytes(msg.document)


class Desktop(unittest.IsolatedAsyncioTestCase):
    async def test_account(self):
        with TemporaryDirectory() as tmp,patch("vault.TelegramClient",Fake):
            src=Path(tmp)/"Résumé.pdf"
            src.write_bytes(b"secret sample"*120000)
            dest=Path(tmp)/"verified"
            vault=Vault(lambda name:dest if name else src)
            async def act(op,phase,**args):
                result=await vault.request(op,args)
                self.assertEqual(result["phase"],phase,result)
                return result
            await act("connect","code",id="12345",hash="a"*32,phone="+12345678910")
            await act("verify","two",code="12345")
            await act("verify","create",two="example")
            password="only a test password"
            await act("unlock","ready",passphrase=password,confirm=password)
            await act("upload","ready")
            msg=vault.client.msgs[1]
            self.assertNotIn(src.name,msg.raw_text)
            self.assertNotIn(b"secret sample",msg.document)
            await act("lock","unlock")
            await act("unlock","unlock",passphrase="wrong passphrase")
            await act("unlock","ready",passphrase=password)
            result=await act("refresh","ready")
            self.assertEqual(result["files"][0]["name"],src.name)
            self.assertEqual(vault.client.reads,0)
            await act("download","ready",mid="2")
            self.assertEqual(dest.read_bytes(),src.read_bytes())
            dest.write_bytes(b"existing")
            await act("download","ready",mid="2")
            self.assertEqual(dest.read_bytes(),b"existing")
            dest.unlink()
            msg.document=msg.document[:-1]+bytes([msg.document[-1]^1])
            await act("download","ready",mid="2")
            self.assertFalse(dest.exists())
            await act("logout","login")
            self.assertIsNone(vault.key)

    async def test_empty(self):
        with TemporaryDirectory() as tmp:
            src,enc,out=[Path(tmp)/p for p in ("empty","enc","out")]
            src.touch()
            key=bytes(range(32))
            cap=cipher.encrypt(key,src,enc)
            with self.assertRaises(InvalidTag):
                cipher.decrypt(bytes(32),cap,enc,out)
            self.assertFalse(out.exists())
            cipher.decrypt(key,cap,enc,out)
            self.assertEqual(out.stat().st_size,0)


if __name__=="__main__":unittest.main()
