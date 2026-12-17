import asyncio
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import patch
from services import Fake, Vault, cipher, errors


class Messages(Fake):
    def __init__(self):
        super().__init__()
        self.deleted = set()
        self.peer = 789

    async def get_me(self):
        return SimpleNamespace(id=789, premium=False)

    async def get_messages(self, peer, ids):
        assert peer == 'me'
        def load(i):
            if i in self.deleted:
                return None
            msg = self.msgs[i-1]
            msg.chat_id = self.peer
            return msg
        return [load(i) for i in ids] if isinstance(ids, list) else load(ids)

    async def iter_messages(self, peer, search, limit):
        async for msg in super().iter_messages(peer,search,limit):
            if msg.id not in self.deleted:
                yield msg

    async def delete_messages(self, peer, ids, revoke):
        assert peer == 'me' and revoke and len(ids) <= 100
        assert all(self.msgs[i-1].document for i in ids)
        self.deleted.update(ids)


class TrashQueue(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        tmp=TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path=Path(tmp.name)
        self.root=self.path/"GitHub"
        (self.root/'scripts'/'empty').mkdir(parents=True)
        self.src=self.root/'scripts'/'sample.MP4'
        self.src.write_bytes(b"example bytes")
        self.other=self.path/'loose.otherext'
        self.other.write_bytes(b"other")
        self.progress=[]
        self.v=Vault(lambda _: (self.other,),lambda: (self.root,),lambda i,n:self.progress.append((i,n)))
        self.v.phase="ready"
        self.client=self.v.client=Messages()
        self.v.key,self.v.marker=cipher.new_marker("example passphrase")
        await self.client.send_message('me',self.v.marker)
        self.addAsyncCleanup(self.v.close)

    async def req(self,op,ok=True,**args):
        result=await self.v.request(op,args)
        self.assertEqual(result["ok"],ok,result)
        if op == "purge_folder" and ok and self.v.deletion_task:
            await self.v.deletion_task
        return result

    async def test_trash_recovers_entire_branch_after_unlock_and_handles_conflict(self):
        result=await self.req("upload_folder")
        fid=result["folders"][0]["id"]
        self.assertEqual(result['files'][0]['modified'],self.src.stat().st_mtime_ns//1000000)
        r=await self.req('trash_folder',id=fid)
        self.assertEqual((r['files'],r['folders']),([],[]))
        self.assertEqual((r['trash'][0]['count'],r['trash'][0]['subfolders']),(1,2))
        self.assertFalse(self.client.deleted)
        await self.req('mkdir',False,parent=fid,name='invalid')
        await self.req('lock')
        r=await self.req('unlock',passphrase='example passphrase')
        self.assertEqual(len(r['trash']),1)
        await self.req('mkdir',name='GitHub')
        await self.req('restore_folder',id=fid)
        r=await self.req('refresh')
        self.assertEqual({f['name'] for f in r['folders']},{'GitHub','GitHub (2)','scripts','empty'})
        self.assertEqual(r['files'][0]['parent'],result['files'][0]['parent'])
        self.assertFalse(r['trash'])
        self.assertFalse(any("sample.MP4" in m.raw_text or "GitHub" in m.raw_text for m in self.client.msgs))

    async def test_permanent_confirmation_scope_and_replay(self):
        r=await self.req('upload_folder')
        fid=r['folders'][0]['id']
        mid=r['files'][0]['id']
        await self.req('upload')
        await self.req("purge_folder",False,id=fid,revision="invalid")
        rev=(await self.req("trash_folder",id=fid))['trash'][0]['revision']
        await self.req("purge_folder",False,id=fid,revision='stale')
        self.client.peer=999
        await self.req("purge_folder",id=fid,revision=rev)
        self.assertFalse(self.client.deleted)
        self.client.peer=789
        await self.req("purge_folder",id=fid,revision=rev)
        self.assertEqual(self.client.deleted,{mid})
        r=await self.req("refresh")
        self.assertEqual((r['folders'],r['trash']),([],[]))
        self.assertEqual(r['files'][0]['name'],self.other.name)
        self.assertEqual(self.src.read_bytes(),b"example bytes")
        self.assertEqual(r['message'],"File list refreshed.")

    async def test_separately_trashed_child_survives_parent_deletion(self):
        r=await self.req('upload_folder')
        root,child,_=r['folders']
        await self.req('trash_folder',id=child['id'])
        r=await self.req('trash_folder',id=root['id'])
        await self.req('purge_folder',id=root['id'],revision=r['trash'][0]['revision'])
        await self.req('restore_folder',id=child['id'])
        r=await self.req('refresh')
        self.assertEqual(r['folders'][0]['parent'],0)
        self.assertEqual(r['files'][0]['parent'],child['id'])
        self.assertFalse(self.client.deleted)

    async def test_picker_works_during_upload_and_tickets_expire(self):
        started=asyncio.Event()
        go=asyncio.Event()
        sender=self.client.send_file
        async def paused(*a,**kw):
            started.set()
            await go.wait()
            return await sender(*a,**kw)
        self.client.send_file=paused
        ticket=await self.v.select_upload("upload_folder",0)
        upload=asyncio.create_task(self.req('upload_folder',**ticket))
        await asyncio.wait_for(started.wait(),2)
        selection=await asyncio.wait_for(self.v.select_upload('upload',0),2)
        self.assertEqual(set(selection),{'ticket'})
        self.assertFalse(upload.done())
        go.set()
        await upload
        r=await self.req('upload',**selection)
        self.assertEqual(len(r['files']),2)
        await self.req('upload',False,**selection)
        selection=await self.v.select_upload('upload',0)
        await self.req('lock')
        await self.req('unlock',passphrase='example passphrase')
        await self.req('upload',False,**selection)

    async def test_rate_limit_retry_and_no_duplicate(self):
        previous=self.client.send_file
        async def limited(*a,**kw):
            self.client.send_file=previous
            raise errors.FloodWaitError(request=None,capture=2)
        self.client.send_file=limited
        with patch("vault.asyncio.sleep") as delay:
            r=await self.req('upload_folder')
            delay.assert_awaited_once_with(2)
        self.assertIn((-2,0),self.progress)
        self.assertEqual(len(r['files']),1)

    async def test_large_purge_recovers_after_interrupted_batch(self):
        for i in range(104):
            (self.root/("notes"+str(i))).touch()
        r=await self.req("upload_folder")
        fid=r['folders'][0]['id']
        rev=(await self.req("trash_folder",id=fid))['trash'][0]['revision']
        delete=self.client.delete_messages
        async def fail_second(*a,**kw):
            if self.client.deleted: raise OSError()
            await delete(*a,**kw)
        self.client.delete_messages=fail_second
        await self.req("purge_folder",id=fid,revision=rev)
        self.assertEqual(len(self.client.deleted),100)
        self.client.delete_messages=delete
        r=await self.req('refresh')
        self.assertEqual(r['trash'][0]['count'],5)
        await self.req("purge_folder",id=fid,revision=r['trash'][0]['revision'])
        self.assertEqual(len(self.client.deleted),105)
        r=await self.req('refresh')
        self.assertFalse(r['trash'])
        self.assertFalse(r['folders'])

    async def test_share_sends_encrypted_copy_to_username(self):
        r=await self.req('upload_folder')
        mid=r['files'][0]['id']
        sent=[]
        original=self.client.send_file
        async def capture(peer,path,caption,**kwargs):
            sent.append((peer,Path(path).read_bytes(),caption))
            return await original(peer,path,caption,**kwargs)
        self.client.send_file=capture
        result=await self.req('share',mid=mid,username='@friend_user')
        self.assertEqual(len(sent),1)
        self.assertEqual(sent[0][0],'friend_user')
        self.assertTrue(sent[0][1])
        self.assertTrue(sent[0][2].startswith(cipher.FILE))

    async def test_334_file_folder_and_throttled_verification(self):
        for i in range(333):
            target=self.root/"scripts"/str(i%9)
            target.mkdir(exist_ok=True)
            (target/("sample-" + str(i) + ".mp3")).write_bytes(b"test")
        percentages=[]
        self.v.byte_progress=lambda i,n,p: percentages.append((i,n,p))
        send=self.client.send_file
        async def report(*a,**kw):
            size=Path(a[1]).stat().st_size
            kw["progress_callback"](size,size)
            return await send(*a,**kw)
        self.client.send_file=report
        r=await self.req("upload_folder")
        self.assertEqual(len(r["files"]),334)
        self.assertEqual(len(percentages),334)
        self.assertEqual(percentages[-1][-1],100)
        fid=r["folders"][0]["id"]
        rev=(await self.req("trash_folder",id=fid))["trash"][0]["revision"]
        read=self.client.get_messages
        async def throttle_once(*a,**kw):
            if len(self.client.deleted)==200:
                self.client.get_messages=read
                raise errors.FloodWaitError(request=None,capture=30)
            return await read(*a,**kw)
        self.client.get_messages=throttle_once
        with patch("vault.asyncio.sleep") as delay:
            await self.req("purge_folder",id=fid,revision=rev)
            delay.assert_awaited_once_with(30)
        self.assertEqual(len(self.client.deleted),334)
        self.assertIn((334,334),self.progress)
        r=await self.req("refresh")
        self.assertFalse(r["trash"] or r["files"] or r["folders"])
