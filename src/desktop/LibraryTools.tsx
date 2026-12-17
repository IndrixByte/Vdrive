import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Filter, RotateCcw, Search, Trash2, X } from "lucide-react";
import { SpatialIcon } from "../components/SpatialIcon";
import { formatBytes, formatDateLabel, getCategoryLabel, inferFileCategory } from "../utils/format";
import { byName } from "./Folders";
import type { Entry, Folder, Run, Trashed } from "./vaultApi";

type FileRecord = Entry & ReturnType<typeof inferFileCategory>;
const compare = new Intl.Collator(undefined, {numeric: true, sensitivity: "base"});

function byDate(a: Folder, b: Folder) {
  return Date.parse(b.date) - Date.parse(a.date) || b.id - a.id;
}

export function sortFiles(files: FileRecord[], sort: string) {
  files.sort((a, b) => {
    const reverse = sort.endsWith("-desc") ? -1 : 1;
    if (sort === "newest" || sort === "oldest") return (sort === "newest" ? 1 : -1) * byDate(a,b);
    if (sort === "name" || sort === "name-desc") return reverse * byName(a,b);
    if (sort === "size" || sort === "smallest") return (sort === "size" ? b.size-a.size : a.size-b.size) || byName(a,b);
    if (sort.startsWith("modified") || sort.startsWith("created")) {
      const field = sort.startsWith("modified") ? "modified" : "created";
      const left = a[field], right = b[field];
      if (!left || !right) return Number(!!right)-Number(!!left) || byName(a,b);
      return reverse * (left-right) || byName(a,b);
    }
    const kind = sort.startsWith("kind")
      ? compare.compare(getCategoryLabel(a.category),getCategoryLabel(b.category)) : 0;
    return reverse * (kind || compare.compare(a.extension ?? "", b.extension ?? "")) || byName(a,b);
  });
}

export function folderStats(folders: Folder[], files: Entry[]) {
  const stats = new Map(folders.map(f => [f.id, {size:0, count:0, subfolders:0, pending:0}]));
  const byId = new Map(folders.map(f => [f.id,f]));
  for (const f of files) {
    const parent = stats.get(f.parent);
    if (parent) { parent.count++; parent.size += f.size; }
  }
  for (const f of folders) {
    const parent = stats.get(f.parent);
    if (parent) parent.pending++;
  }
  const ready = folders.filter(f => stats.get(f.id)!.pending === 0);
  while (ready.length) {
    const folder = ready.pop()!;
    const parent = stats.get(folder.parent);
    if (!parent) continue;
    const info = stats.get(folder.id)!;
    parent.count += info.count;
    parent.size += info.size;
    parent.subfolders += info.subfolders+1;
    if (--parent.pending === 0) ready.push(byId.get(folder.parent)!);
  }
  return stats;
}

export function sortFolders(folders: Folder[], sort: string, stats: ReturnType<typeof folderStats>) {
  return [...folders].sort((a,b) => {
    if (sort === "newest" || sort === "oldest") return (sort === "newest" ? 1 : -1)*byDate(a,b);
    if (sort === "size" || sort === "smallest")
      return (sort === "size" ? -1 : 1)*(stats.get(a.id)!.size - stats.get(b.id)!.size) || byName(a,b);
    return (sort === "name-desc" ? -1 : 1)*byName(a,b);
  });
}

export function SortOptions() {
  return <>
    <optgroup label="Date added">
      <option value="newest">Newest first</option>
      <option value="oldest">Oldest first</option>
    </optgroup>
    <optgroup label="Name and type">
      <option value="name">Name A–Z</option>
      <option value="name-desc">Name Z–A</option>
      <option value="kind">Kind A–Z</option>
      <option value="kind-desc">Kind Z–A</option>
      <option value="extension">Extension A–Z</option>
      <option value="extension-desc">Extension Z–A</option>
    </optgroup>
    <optgroup label="Size">
      <option value="size">Largest first</option>
      <option value="smallest">Smallest first</option>
    </optgroup>
    <optgroup label="Original dates · unknown last">
      <option value="modified-desc">Modified ↓</option>
      <option value="modified">Modified ↑</option>
      <option value="created-desc">Created ↓</option>
      <option value="created">Created ↑</option>
    </optgroup>
  </>;
}

export const extensionName = (ext: string) => ext ? "." + ext : "No extension";

export function ExtensionPicker({counts, chosen, change}: {
  counts: Map<string,number>; chosen: Set<string>; change: (next:Set<string>)=>void;
}) {
  const [open,setOpen] = useState(false);
  const [term,setTerm] = useState("");
  const [limit,setLimit] = useState(60);
  const panel = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const entries = useMemo(() => {
    const all = new Set([...counts.keys(),...chosen]);
    const filter = term.trim().toLowerCase().replace(/^\./,"");
    return Array.from(all).filter(ext=>extensionName(ext).toLowerCase().includes(filter))
      .sort((a,b)=>Number(!a)-Number(!b)||compare.compare(a,b));
  }, [counts,chosen,term]);
  function close() { setOpen(false); trigger.current?.focus(); }
  function toggle(ext:string) {
    const next = new Set(chosen);
    if (next.has(ext)) next.delete(ext);
    else next.add(ext);
    change(next);
  }
  useEffect(()=>{
    if (!open) return;
    setTerm(""); setLimit(60);
    search.current?.focus();
    function outside(event:Event) {
      if (!panel.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown",outside);
    document.addEventListener("focusin",outside);
    return ()=>{
      document.removeEventListener("pointerdown",outside);
      document.removeEventListener("focusin",outside);
    };
  },[open]);
  const label = !chosen.size ? "File types" : chosen.size === 1 ? extensionName([...chosen][0]) : chosen.size + " types";
  return <div className="vd-types" ref={panel}
    onKeyDown={e=>{if(open && e.key==="Escape"){e.stopPropagation();close();}}}>
    <button type="button" ref={trigger} className="vd-control vd-types-trigger" aria-expanded={open}
      aria-label="Filter by extension" title={chosen.size ? [...chosen].map(extensionName).join(", ") : "Filter by extension"}
      data-active={chosen.size>0} onClick={()=>setOpen(!open)}>
      <Filter size={15}/><span>{label}</span><ChevronDown size={13}/>
    </button>
    {open && <div className="vd-types-panel" role="group" aria-label="File extensions">
      <header><strong>File extensions</strong>
        <button type="button" className="vd-text-button" onClick={()=>{change(new Set());setTerm("");}}>Clear</button>
      </header>
      <label className="vd-search"><Search size={15}/>
        <input type="search" aria-label="Find extension" placeholder="Search extensions" ref={search} value={term}
          onChange={event=>{setTerm(event.target.value);setLimit(60);}}
          onKeyDown={event=>{if (event.key==="Enter" && entries.length) {
            const exact=term.trim().toLowerCase().replace(/^\./,"");
            if (entries.includes(exact) && term) toggle(exact);
            else if(entries.length===1) toggle(entries[0]);
          }}} />
      </label>
      <div className="vd-type-list">
        {entries.slice(0,limit).map(ext=><button key={ext} role="checkbox" aria-checked={chosen.has(ext)}
          aria-label={extensionName(ext)} type="button" onClick={()=>toggle(ext)}>
          <i>{chosen.has(ext) && <Check size={12}/>}</i><span title={extensionName(ext)}>{extensionName(ext)}</span>
          <small>{counts.get(ext) ?? 0}</small>
        </button>)}
        {entries.length>limit && <button className="vd-text-button" onClick={()=>setLimit(limit+60)}>More types</button>}
        {!entries.length && <p>{term ? "No matching extensions." : "No file types here yet."}</p>}
      </div>
      <footer><span>{chosen.size ? chosen.size+" selected" : "All extensions"}</span>
        <button className="vd-control" onClick={close}>Done</button></footer>
    </div>}
  </div>;
}

export function describe(item: {count:number; subfolders:number; size:number}) {
  return [item.count + (item.count===1 ? " file" : " files"),
    item.subfolders + (item.subfolders===1 ? " subfolder" : " subfolders"),formatBytes(item.size)].join(" · ");
}

export function TrashDialog({items,run,busy,close}:{
  items: Trashed[]; run:Run; busy:boolean; close:()=>void
}) {
  const [review,setReview] = useState<Trashed>();
  const [note,setNote] = useState("");
  const [error,setError] = useState(false);
  const [limit,setLimit] = useState(50);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const previous=document.activeElement as HTMLElement;
    panel.current?.focus();
    return ()=>previous?.focus();
  },[]);
  useEffect(()=>{panel.current?.focus();},[review]);
  async function update(item:Trashed, permanent=false) {
    setError(false);
    setNote(permanent ? "Checking Saved Messages and deleting files…" : "Restoring folder…");
    const onProgress = (event: Event) => {
      const [index, total] = (event as CustomEvent<number[]>).detail;
      if (index < 0) setNote(`Telegram rate limit · retrying in ${-index}s`);
      else if (total > 0) setNote(`Deleted ${index} of ${total} encrypted files…`);
      else setNote("Checking Saved Messages…");
    };
    if (permanent) window.addEventListener("vd-import",onProgress);
    let result;
    try {
      result=await run(permanent?"purge_folder":"restore_folder",{id:String(item.id),revision:item.revision});
    } finally {
      window.removeEventListener("vd-import",onProgress);
    }
    setError(!result?.ok);
    setNote(result?.message || "Couldn’t update Trash. Try refreshing the vault.");
    setReview(undefined);
    if (permanent && result?.ok) close();
  }
  return <div className="vd-overlay" onMouseDown={e=>{if(!busy && e.currentTarget===e.target)close();}}>
    <div className="vd-folder-dialog vd-trash-dialog" role="dialog" aria-labelledby="trash-title" aria-modal="true"
      ref={panel} tabIndex={-1} onKeyDown={e=>{
        if(e.key==="Escape"&&!busy) { if(review)setReview(undefined);else close(); }
        if(e.key!=="Tab")return;
        const buttons=panel.current?.querySelectorAll<HTMLElement>("button:enabled");
        if(!buttons?.length)return;
        const first=buttons[0],last=buttons[buttons.length-1];
        if(e.shiftKey && (document.activeElement===first || document.activeElement===panel.current)) {last.focus();e.preventDefault();}
        else if(!e.shiftKey && document.activeElement===last) {first.focus(); e.preventDefault();}
      }}>
      <header><Trash2 size={21}/><h2 id="trash-title">{review?"Delete forever?":"Trash"}</h2>
        <button className="vd-icon" disabled={busy} onClick={close} aria-label="Close Trash"><X size={17}/></button>
      </header>
      {review ? <>
        <p><strong>{review.name}</strong><br/>{describe(review)}</p>
        <p>This permanently deletes the encrypted files in this folder and its subfolders from Telegram Saved Messages. You can’t undo this. Finder originals stay on your Mac.</p>
        <footer><button className="vd-control" disabled={busy} onClick={()=>setReview(undefined)}>Cancel</button>
          <button className="vd-control vd-danger" disabled={busy} onClick={()=>update(review,true)}>Delete forever</button></footer>
      </> : <>
        <p className="vd-dialog-path">{items.length ? "Restore a folder or permanently delete its encrypted contents." : "Trash is empty."}</p>
        <div className="vd-trash-list">
          {items.slice(0,limit).map(item=><div className="vd-trash-item" key={item.id}>
            <SpatialIcon category="folder"/>
            <div><strong title={item.name}>{item.name}</strong><small>{describe(item)}</small>
              <small>Moved to Trash · {formatDateLabel(item.deleted)}</small></div>
            <button className="vd-control" disabled={busy} onClick={()=>update(item)} aria-label={"Restore "+item.name}><RotateCcw size={14}/> Restore</button>
            <button className="vd-icon" disabled={busy} onClick={()=>{setNote("");setReview(item);}}
              aria-label={"Delete "+item.name+" forever"} title="Delete forever…"><Trash2 size={17}/></button>
          </div>)}
          {items.length>limit && <button className="vd-text-button" onClick={()=>setLimit(limit+50)}>Show more</button>}
        </div>
      </>}
      {note && <p role="status" className={error?"vd-folder-error":"vd-dialog-path"}>{note}</p>}
    </div>
  </div>;
}
