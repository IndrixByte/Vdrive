import type { UploadFiles } from "./finder";
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ArrowDownToLine, ArrowDownUp, ChevronRight,
  HardDrive, LayoutGrid, List, Upload, RefreshCw, Search,
  X, FolderPlus, FolderInput, Ellipsis, UploadCloud, FolderUp, Share2, UserCircle,
} from "lucide-react";
import { SpatialIcon as FileIcon } from "../components/SpatialIcon";
import { formatBytes, formatDateLabel, inferFileCategory } from "../utils/format";
import { VaultArtwork } from "../components/VaultArtwork";

import { FolderDialog, FolderShortcuts, indexFolders, root, type FolderAction } from "./Folders";
import { useVaultDrop } from "./useVaultDrop";
import { describe, ExtensionPicker, extensionName, folderStats, sortFiles, sortFolders, SortOptions, TrashDialog } from "./LibraryTools";
import type { Entry, Folder, Run, Trashed, TelegramProfile } from "./vaultApi";

const groups = [
  { id: "all", label: "All files", icon: "folder", color: "" },
  { id: "document", label: "Documents", icon: "document", color: "#77caff" },
  { id: "image", label: "Images", icon: "image", color: "#ce8aff" },
  { id: "media", label: "Media", icon: "video", color: "#ff6daa" },
  { id: "other", label: "Other", icon: "archive", color: "#ffaa56" },
] as const;

const pageSize = 50;

function fileGroup(category: ReturnType<typeof inferFileCategory>["category"]) {
  if (category === "document" || category === "image") return category;
  if (category === "video" || category === "audio") return "media";
  return "other";
}

export function VaultBrowser({ brand, session, files, folders, trash, profile, busy, canUpload, transferring, status, run, failed, uploadFiles }: {
  canUpload: boolean;
  transferring: boolean;
  trash: Trashed[];
  brand: ReactNode;
  session: ReactNode;
  folders: Folder[];
  failed: boolean;
  uploadFiles: UploadFiles;
  files: Entry[];
  busy: boolean;
  status: ReactNode;
  run: Run;
  profile?: TelegramProfile;
}) {
  const [section, setSection] = useState<(typeof groups)[number]["id"]>("all");
  const [folderId, setFolderId] = useState(0);
  const [trashOpen, setTrashOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [types, setTypes] = useState(new Set<string>());
  const navigation = useRef(0);
  const version = navigation.current;
  const stats = useMemo(() => folderStats(folders,files), [folders,files]);
  const [dialog, setDialog] = useState<FolderAction>();
  const tree = useMemo(() => indexFolders(folders, files), [folders, files]);
  const current = tree.byId.get(folderId) ?? root;
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("newest");
  const [view, setView] = useState<"list" | "grid">("list");
  const [folderLimit, setFolderLimit] = useState(pageSize);
  const [limit, setLimit] = useState(pageSize);
  const [selectedId, setSelectedId] = useState<number>();
  const clipboard = useRef<{ item: Entry; cut: boolean } | undefined>(undefined);
  const [shareFile, setShareFile] = useState<Entry>();
  const [shareUsername, setShareUsername] = useState("");
  const [shareBusy, setShareBusy] = useState(false);
  const searchInput = useRef<HTMLInputElement>(null);
  const fileArea = useRef<HTMLDivElement>(null);
  const label = section === "all" ? current.name : groups.find((g) => g.id === section)!.label;
  const term = query.trim().toLowerCase();
  const globalSearch = section !== "all" || !!term || types.size > 0;
  const byType = sort.startsWith("extension") || sort.startsWith("kind");
  const dateField = sort.startsWith("modified") ? "modified" : sort.startsWith("created") ? "created" : undefined;
  function dateLabel(file:Entry) {
    if (!dateField) return formatDateLabel(file.date);
    const timestamp = file[dateField];
    return timestamp ? formatDateLabel(new Date(timestamp).toISOString()) : "Unknown";
  }
  function afterUpload(id:number) {
    if (navigation.current === version && !transferring && !globalSearch && id !== current.id) openFolder(id);
  }
  const path = tree.path(current.id);
  const drop = useVaultDrop({
    busy: busy || !!dialog || trashOpen, canUpload: canUpload && !dialog && !trashOpen,
    current: current.id, run, uploadFiles, onUploaded: afterUpload,
  });
  const { entries, counts, bytes, total } = useMemo(() => {
    const counts = { all: files.length, document: 0, image: 0, media: 0, other: 0 };
    const bytes = { all: 0, document: 0, image: 0, media: 0, other: 0 };
    const entries = files.map((file) => {
      const format = inferFileCategory(file.name);
      const group = fileGroup(format.category);
      counts[group] += 1;
      bytes[group] += file.size;
      bytes.all += file.size;
      return { ...file, ...format, group };
    });
    return { entries, counts, bytes, total: bytes.all };
  }, [files]);

  const scope = useMemo(() => {
    if (section !== "all") return entries.filter(file => file.group === section);
    if (!current.id) return entries;
    const descendants = new Set([current.id]);
    for (const id of descendants) for (const child of tree.children.get(id) ?? []) descendants.add(child.id);
    return entries.filter(file=>descendants.has(file.parent));
  }, [entries,tree,current.id,section]);
  const extensions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const file of scope) {
      const ext = file.extension ?? "";
      counts.set(ext, (counts.get(ext) ?? 0) + 1);
    }
    return counts;
  },[scope]);
  const matches = useMemo(() => {
    const source = term && section === "all" && !types.size ? entries : scope;
    const filtered = source.filter(file =>
      (globalSearch || byType || file.parent === current.id) && (!types.size || types.has(file.extension ?? "")) &&
      (!term || file.name.toLowerCase().includes(term)));
    sortFiles(filtered,sort);
    return filtered;
  }, [entries, scope, section, term, sort, current.id, types, globalSearch, byType]);

  const visibleFolders = useMemo(() => {
    if (section !== "all" || types.size) return [];
    const source = !term ? tree.children.get(current.id) ?? [] :
      folders.filter(folder=>folder.name.toLowerCase().includes(term));
    return sortFolders(source,sort,stats);
  }, [tree, current.id, term, section, folders, types, sort, stats]);

  const selected = selectedId === undefined ? undefined : matches.find((file) => file.id === selectedId);
  const visible = matches.slice(0, limit);
  const empty = !visibleFolders.length && !matches.length && !globalSearch;
  const dropName = tree.byId.get(drop.target ?? 0)?.name ?? root.name;

  useEffect(() => {
    if (dialog || trashOpen) return;
    function onKey(event: KeyboardEvent) {
      const modifier = event.metaKey || event.ctrlKey;
      const editing = event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || (event.target as HTMLElement).isContentEditable;
      if (modifier && !editing && event.key.toLowerCase() === "z") {
        event.preventDefault();
        void run(event.shiftKey ? "redo" : "undo");
        return;
      }
      if (modifier && !editing && (event.key.toLowerCase() === "x" || event.key.toLowerCase() === "c") && selected) {
        event.preventDefault();
        clipboard.current = { item: selected, cut: event.key.toLowerCase() === "x" };
        return;
      }
      if (modifier && !editing && event.key.toLowerCase() === "v" && clipboard.current) {
        event.preventDefault();
        const clip = clipboard.current;
        void run(clip.cut ? "move_file" : "copy_file", { id: String(clip.item.id), mid: String(clip.item.id), parent: String(current.id) }).then(() => { if (clip.cut) clipboard.current = undefined; });
        return;
      }
      if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.key.toLowerCase() === "n") {
        event.preventDefault();
        if (!busy) setDialog({ kind: "mkdir", parent: current.id });
      }
      if (event.key.toLowerCase() === "f" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        searchInput.current?.focus();
        searchInput.current?.select();
      }
      if (event.key === "Escape") {
        if (document.activeElement === searchInput.current) setQuery("");
        else setSelectedId(undefined);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dialog, current.id, busy, trashOpen]);

  function resetResults() {
    navigation.current++;
    setLimit(pageSize);
    setFolderLimit(pageSize);
    setSelectedId(undefined);
    fileArea.current?.scrollTo({ top: 0 });
  }

  function openFolder(id: number) {
    setTypes(new Set());
    setFolderId(id);
    setSection("all");
    setQuery("");
    resetResults();
  }

  async function pick(kind: "upload" | "upload_folder") {
    await run(kind, { parent: String(current.id) });
  }

  function save(file: Entry) {
    run("download", { mid: String(file.id) });
  }

  async function share(file: Entry) {
    if (!shareUsername.trim()) return;
    setShareBusy(true);
    try {
      const result = await run("share", { mid: String(file.id), username: shareUsername.trim() });
      if (result?.ok) { setShareFile(undefined); setShareUsername(""); }
    } finally { setShareBusy(false); }
  }

  const uploadFolder = (
    <button type="button" disabled={!canUpload} className="vd-control vd-upload-folder" aria-label="Upload folder"
      title="Upload folder from Finder" onClick={() => pick("upload_folder")}>
      <FolderUp size={17} /> <span>Upload folder</span>
    </button>
  );

  return (
    <main className="vd-workspace">
      <aside className="vd-sidebar" aria-label="Vault categories">
        {brand}
        <div className="vd-location">
          <FileIcon category="plane" />
          <span><strong>Telegram vault</strong><small>Saved Messages</small></span>
        </div>
        <button type="button" className="vd-profile-trigger" disabled={!profile} onClick={() => setProfileOpen(true)}>
          <UserCircle size={19} /><span><strong>{profile?.display_name || "Telegram profile"}</strong>
            <small>{profile?.username ? "@" + profile.username : "Profile details"}</small></span>
        </button>
        <h2 className="vd-section-label">Library</h2>
        <nav className="vd-nav" aria-label="Files">
          {groups.map(({ id, label, icon }) => (
            <button type="button" key={id} aria-pressed={section === id && !current.id}
              data-vd-dest={id === "all" ? 0 : undefined} className={id === "all" && drop.target === 0 ? "is-target" : ""}
              onClick={() => { setTypes(new Set()); setFolderId(0); setSection(id); setQuery(""); resetResults(); }}>
              <FileIcon category={icon} /> <span>{label}</span> <small>{counts[id]}</small>
            </button>
          ))}
          <button type="button" aria-label="Trash" className="vd-trash-trigger" disabled={busy}
            title="Trash" onClick={()=>setTrashOpen(true)}>
            <FileIcon category="trash"/><span>Trash</span><small>{trash.length}</small>
          </button>
        </nav>
        {!!folders.length && <FolderShortcuts tree={tree} current={current.id} openFolder={openFolder} highlighted={drop.target} />}
        <section className={empty ? "vd-storage" : "vd-storage vd-storage-full"} aria-label="Vault storage">
          <div className="vd-storage-content">
            {!empty && <VaultArtwork />}
            <span><FileIcon category="shield" /> Encrypted</span><strong>{formatBytes(total)}</strong>
          </div>
          <div className="vd-storage-track" aria-hidden="true">
            {total > 0 && groups.map(({ id, color }) => id !== "all" && bytes[id] > 0 && (
              <span key={id} style={{ width: `${100 * bytes[id] / total}%`, backgroundColor: color }} />
            ))}
          </div>
        </section>
        {session}
      </aside>
      <section className="vd-browser" aria-labelledby="vd-browser-title">
        <div className="vd-browser-heading">
          <div className="vd-browser-title">
            <nav className="vd-location-path" aria-label="Folder path" data-root={!current.id}>
              <HardDrive size={14} />
              {path.map((part, index) => (
                <Fragment key={part.id}>
                  {index > 0 && <ChevronRight size={13} />}
                  <button data-vd-dest={part.id} title={part.name} className={drop.target === part.id ? "is-target" : ""}
                    onClick={() => openFolder(part.id)}>{index ? part.name : "Vault"}</button>
                </Fragment>
              ))}
              {!current.id && <><ChevronRight size={13} /> Files</>}
            </nav>
            <div className="vd-folder-heading">
              <h1 id="vd-browser-title" title={label}>{label}</h1>
              {!!current.id && <button className="vd-icon" disabled={busy} aria-label="Current folder options"
                onClick={() => setDialog({ kind: "manage", item: current })}><Ellipsis size={18} /></button>}
            </div>
          </div>
          <div className="vd-heading-actions">
            <button type="button" className="vd-control vd-icon" aria-label="Refresh files" title="Refresh files"
              disabled={busy} onClick={() => run("refresh")}><RefreshCw size={17} /></button>
            <button type="button" className="vd-control vd-create-folder" disabled={busy}
              aria-label="New folder" title="New folder (⇧⌘N)" onClick={() => setDialog({ kind: "mkdir", parent: current.id })}>
              <FolderPlus size={17} /> <span>New folder</span>
            </button>
            <button type="button" className="vd-control vd-share-toolbar" disabled={busy || (!selected && matches.length !== 1)}
              aria-label="Share encrypted file" title={selected ? "Share encrypted file via Telegram username" : matches.length === 1 ? "Share the only file in this folder" : "Select a file to share"}
              onClick={() => { const target = selected ?? (matches.length === 1 ? matches[0] : undefined); if (target) setShareFile(target); }}>
              <Share2 size={17} /> <span>Share</span>
            </button>
            {!empty && uploadFolder}
            {!empty && (
              <button type="button" className="vd-button vd-primary" disabled={!canUpload} onClick={() => pick("upload")}>
                <Upload size={17} /> Add file
              </button>
            )}
          </div>
        </div>
        <div className="vd-browser-tools">
          <label className="vd-search">
            <Search size={17} />
            <input ref={searchInput} value={query} type="search" aria-label="Search files" placeholder={types.size ? "Search filtered files" : section === "all" ? "Search entire vault" : "Search " + label.toLowerCase()}
              onChange={(event) => { setQuery(event.target.value); resetResults(); }} />
            {!query && <kbd aria-hidden="true">⌘ F</kbd>}
          </label>
          <div className="vd-view-controls">
            <ExtensionPicker counts={extensions} chosen={types} change={next=>{setTypes(next);resetResults();}}/>
            <label className="vd-control vd-sort">
              <ArrowDownUp size={16} />
              <select aria-label="Sort files" value={sort} onChange={(event) => { setSort(event.target.value); resetResults(); }}>
                <SortOptions/>
              </select>
            </label>
            <div className="vd-view-toggle" role="group" aria-label="File view">
              <button className="vd-icon" type="button" aria-label="List view" title="List view"
                aria-pressed={view === "list"} onClick={() => setView("list")}><List size={17} /></button>
              <button className="vd-icon" type="button" aria-label="Grid view" title="Grid view"
                aria-pressed={view === "grid"} onClick={() => setView("grid")}><LayoutGrid size={16} /></button>
            </div>
          </div>
        </div>
        {types.size > 0 && <div className="vd-filter-summary">
          <span>{matches.length} {matches.length===1?"file":"files"} · {current.id ? "Including subfolders" : section==="all" ? "Entire vault" : label}</span>
          <strong>{[...types].slice(0,5).map(extensionName).join("  ·  ")}{types.size>5 ? "  +" + (types.size-5) : ""}</strong>
          <button type="button" className="vd-text-button" onClick={()=>{setTypes(new Set());resetResults();}}>Clear filter <X size={13}/></button>
        </div>}
        <div className="vd-file-area" ref={fileArea}>
          {visibleFolders.length > 0 && (
            <section className="vd-folders" aria-label="Folders in view">
              <h2>Folders <small>{visibleFolders.length}</small></h2>
              <div className="vd-folder-grid">
                {visibleFolders.slice(0, folderLimit).map((folder) => {
                  const count = tree.counts.get(folder.id) ?? 0;
                  return (
                    <div key={folder.id} data-vd-dest={folder.id} draggable={!busy}
                      onDragStart={(event) => drop.startMove(event, folder)}
                      className={`vd-folder-card${drop.target === folder.id ? " is-target" : ""}`}
                      onContextMenu={(event) => {
                        event.preventDefault();
                        if (!busy) setDialog({ kind: "manage", item: folder });
                      }}>
                      <button type="button" className="vd-open-folder" title={tree.pathName(folder.id)}
                        aria-label={`Open folder ${folder.name}`} onClick={() => openFolder(folder.id)}>
                        <FileIcon category="folder" size="md" />
                        <span><strong>{folder.name}</strong>
                          <small>{term ? tree.pathName(folder.parent) : ["size","smallest"].includes(sort) ? formatBytes(stats.get(folder.id)!.size) : `${count} ${count === 1 ? "item" : "items"}`}</small>
                        </span>
                      </button>
                      <button className="vd-icon" aria-label={`Options for ${folder.name}`} disabled={busy}
                        onClick={() => setDialog({ kind: "manage", item: folder })}><Ellipsis size={17} /></button>
                    </div>
                  );
                })}
              </div>
              {visibleFolders.length > folderLimit && (
                <button type="button" className="vd-control vd-more"
                  onClick={() => setFolderLimit(folderLimit + pageSize)}>Show more folders</button>
              )}
            </section>
          )}
          {empty ? (
            <div className={"vd-empty" + (drop.external && drop.target === current.id ? " is-receiving" : "")}>
              <VaultArtwork />
              <h2>{current.id ? "This folder is empty" : "Your vault is empty"}</h2>
              <p>Drop files or folders here to encrypt and upload them.</p>
              <div className="vd-empty-actions">
                <button type="button" className="vd-button vd-primary" disabled={!canUpload} onClick={() => pick("upload")}>
                  <Upload size={18} /> Add file
                </button>
                {uploadFolder}
              </div>
            </div>
          ) : null}
          {globalSearch && !matches.length && !visibleFolders.length && (
            <div className="vd-no-results">
              <Search size={25} />
              <h2>{query.trim() || types.size ? "No matching files" : `No ${label.toLowerCase()} yet`}</h2>
              <button className="vd-text-button" type="button" onClick={() => openFolder(0)}>Show all files</button>
            </div>
          )}
          {matches.length > 0 && (
            <>
              {view === "list" ? (
                <table className="vd-table" aria-label={label}>
                  <thead><tr><th scope="col">Name</th><th scope="col">{dateField === "modified"?"Date modified":dateField==="created"?"Date created":"Date added"}</th>
                    <th scope="col">Size</th><th scope="col" aria-label="Actions" /></tr></thead>
                  <tbody>
                    {visible.map((file) => (
                      <tr key={file.id} draggable={!busy} onDragStart={(event) => drop.startMove(event, file)} className={selected?.id === file.id ? "is-selected" : ""}>
                        <td>
                          <button type="button" className="vd-file-name" aria-pressed={selected?.id === file.id}
                            onClick={() => setSelectedId(file.id)}>
                            <FileIcon category={file.category} size="sm" />
                            <span title={file.name}>{file.name}
                              {sort.startsWith("extension") && <small className="vd-extension">{extensionName(file.extension ?? "")}</small>}
                              {(globalSearch || byType) && <small className="vd-file-path">{tree.pathName(file.parent)}</small>}
                            </span>
                          </button>
                        </td>
                        <td>{dateLabel(file)}</td>
                        <td>{formatBytes(file.size)}</td>
                        <td>
                          <button className="vd-icon vd-save" type="button" disabled={busy} title="Save a copy"
                            aria-label={`Save ${file.name}`} onClick={() => save(file)}><ArrowDownToLine size={17} /></button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <div className="vd-grid" aria-label={label}>
                  {visible.map((file) => (
                    <button type="button" className="vd-file-tile" key={file.id} draggable={!busy}
                      onDragStart={(event) => drop.startMove(event, file)}
                      aria-pressed={selected?.id === file.id} onClick={() => setSelectedId(file.id)}>
                      <FileIcon category={file.category} size="lg" />
                      <strong title={file.name}>{file.name}</strong><small>{formatBytes(file.size)}{sort.startsWith("extension") ? " · " + extensionName(file.extension ?? "") : ""}</small>
                      {(globalSearch || byType) && <small className="vd-file-path">{tree.pathName(file.parent)}</small>}
                    </button>
                  ))}
                </div>
              )}
              {matches.length > limit && (
                <button type="button" className="vd-control vd-more" onClick={() => setLimit(limit + pageSize)}>Show more</button>
              )}
            </>
          )}
        </div>
        {selected && (
          <section className="vd-selection" aria-label="Selected file">
            <FileIcon category={selected.category} size="sm" />
            <div><strong title={selected.name}>{selected.name}</strong>
              <small>{formatBytes(selected.size)} · {formatDateLabel(selected.date)}</small></div>
            <button type="button" className="vd-control vd-move" aria-label="Move to folder" disabled={busy}
              onClick={() => setDialog({ kind: "move", item: selected })}>
              <FolderInput size={16} /> <span>Move</span>
            </button>
            <button type="button" className="vd-control" disabled={busy} onClick={() => save(selected)}>
              <ArrowDownToLine size={16} /> Save a copy
            </button>
            <button type="button" className="vd-control" disabled={busy} onClick={() => setShareFile(selected)}>
              <Share2 size={16} /> Share
            </button>
            <button type="button" className="vd-icon" aria-label="Clear selection" onClick={() => setSelectedId(undefined)}>
              <X size={17} />
            </button>
          </section>
        )}
        <footer className="vd-status" data-uploading={transferring}>
          <span>{visibleFolders.length > 0 && `${visibleFolders.length} ${visibleFolders.length === 1 ? "folder" : "folders"} · `}
            {matches.length} {matches.length === 1 ? "file" : "files"}{byType && !globalSearch && visibleFolders.length>0 ? " including subfolders" : ""}</span>
          <span role="status" className={failed || drop.notice ? "vd-folder-error" : undefined}>{drop.notice || status}</span>
          {transferring && <>
            <button type="button" className="vd-text-button vd-cancel-transfer" onClick={() => run("pause_transfer")}>Pause / resume</button>
            <button type="button" className="vd-text-button vd-cancel-transfer" onClick={() => run("stop_transfer")}>Stop</button>
            <button type="button" className="vd-text-button vd-cancel-transfer" onClick={() => run("cancel_transfer")}>Cancel</button>
          </>}
          {!transferring && /deletion|deleting/i.test(String(status)) && <button type="button" className="vd-text-button vd-cancel-transfer" onClick={() => run("cancel_deletion")}>Cancel deletion</button>}
        </footer>
        {drop.external && drop.target !== undefined && (
          <div className="vd-drop-guide" role="status">
            <UploadCloud size={24} /> <span>Drop to upload into <strong>{dropName}</strong></span>
          </div>
        )}
      </section>
      {trashOpen && <TrashDialog items={trash} busy={busy} run={run} close={()=>setTrashOpen(false)}/>}
      {profileOpen && profile && <div className="vd-overlay" onMouseDown={e=>{if(e.currentTarget===e.target)setProfileOpen(false);}}>
        <section className="vd-folder-dialog vd-profile-dialog" role="dialog" aria-modal="true" aria-labelledby="profile-title">
          <header><UserCircle size={22}/><h2 id="profile-title">Telegram profile</h2>
            <button type="button" className="vd-icon" aria-label="Close profile" onClick={()=>setProfileOpen(false)}><X size={17}/></button>
          </header>
          <div className="vd-profile-fields">
            <div><small>Display name</small><strong>{profile.display_name || "Not set"}</strong></div>
            <div><small>Username</small><strong>{profile.username ? "@" + profile.username : "No username set"}</strong></div>
            <div><small>Phone number</small><strong>{profile.phone ? "+" + profile.phone.replace(/^\+/, "") : "Hidden by Telegram"}</strong></div>
            <div><small>Telegram user ID</small><strong>{profile.id}</strong></div>
          </div>
          <p className="vd-dialog-path">Files are sent through the Telegram account connected to this vault. Usernames are used only when you choose Share.</p>
          <footer><button type="button" className="vd-button vd-primary" onClick={()=>setProfileOpen(false)}>Done</button></footer>
        </section>
      </div>}
      {shareFile && <div className="vd-overlay" onMouseDown={e=>{if(!shareBusy && e.currentTarget===e.target)setShareFile(undefined);}}>
        <form className="vd-folder-dialog vd-share-dialog" role="dialog" aria-modal="true" aria-labelledby="share-title"
          onSubmit={e=>{e.preventDefault(); void share(shareFile);}}>
          <header><Share2 size={21}/><h2 id="share-title">Share encrypted copy</h2>
            <button type="button" className="vd-icon" disabled={shareBusy} aria-label="Close" onClick={()=>setShareFile(undefined)}><X size={17}/></button>
          </header>
          <p><strong>{shareFile.name}</strong></p>
          <p className="vd-dialog-path">Vdrive sends the encrypted file to a Telegram username. Share your vault passphrase separately. The recipient can forward that message to their Saved Messages, then refresh Vdrive to see it.</p>
          <label className="vd-field">Telegram username
            <input className="vd-input" autoFocus required pattern="@?[A-Za-z0-9_]{5,32}" placeholder="@username"
              value={shareUsername} disabled={shareBusy} onChange={e=>setShareUsername(e.target.value)} />
          </label>
          <footer><button type="button" className="vd-control" disabled={shareBusy} onClick={()=>setShareFile(undefined)}>Cancel</button>
            <button type="submit" className="vd-button vd-primary" disabled={shareBusy}>{shareBusy ? "Sending…" : "Send encrypted copy"}</button></footer>
        </form>
      </div>}
      {dialog && <FolderDialog description={dialog.kind === "remove" && stats.has(dialog.item.id) ? describe(stats.get(dialog.item.id)!) : undefined} key={dialog.kind} action={dialog} change={setDialog} tree={tree} busy={busy}
        run={run} close={(saved) => {
          if (saved && dialog.kind === "mkdir") openFolder(dialog.parent);
          if (saved && dialog.kind === "remove" && dialog.item.id === folderId) openFolder(dialog.item.parent);
          setDialog(undefined);
        }} />}
    </main>
  );
}
