import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, ChevronRight, FolderInput, FolderPlus, HardDrive, Pencil, Trash2, X } from "lucide-react";
import { SpatialIcon as FileIcon } from "../components/SpatialIcon";
import type { Entry, Folder, Run } from "./vaultApi";

export const root = { id: 0, parent: 0, name: "All files", date: "" };
export type Item = Folder | Entry;

const names = new Intl.Collator(undefined, { numeric: true });
export function byName(a: Folder, b: Folder) {
  return names.compare(a.name, b.name);
}

export function indexFolders(folders: Folder[], files: Entry[]) {
  const byId = new Map(folders.map((folder) => [folder.id, folder]));
  const children = new Map<number, Folder[]>();
  const counts = new Map<number, number>();
  const sorted = [...folders].sort(byName);
  for (const folder of sorted) {
    const siblings = children.get(folder.parent) ?? [];
    siblings.push(folder);
    children.set(folder.parent, siblings);
    counts.set(folder.parent, siblings.length);
  }
  for (const file of files) {
    counts.set(file.parent, (counts.get(file.parent) ?? 0) + 1);
  }

  function path(id: number) {
    const parents: Folder[] = [];
    let current = byId.get(id);
    while (current) {
      parents.push(current);
      current = byId.get(current.parent);
    }
    return [root, ...parents.reverse()];
  }

  function pathName(id: number) {
    return path(id).map((part) => part.name).join(" / ");
  }

  return { byId, children, counts, path, pathName };
}

type Tree = ReturnType<typeof indexFolders>;
export type FolderAction =
  | { kind: "mkdir"; parent: number }
  | { kind: "manage" | "rename" | "remove"; item: Folder }
  | { kind: "move"; item: Item };

const shortcutPage = 50;

export function FolderShortcuts({ tree, current, openFolder, highlighted }: {
  tree: Tree;
  current: number;
  openFolder: (folder: number) => void;
  highlighted?: number;
}) {
  const [limits, setLimits] = useState(new Map<number, number>());
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  useEffect(() => {
    setExpanded((previous) => {
      const updated = new Set(previous);
      for (const folder of tree.path(current)) updated.add(folder.id);
      return updated;
    });
  }, [current, tree]);

  const activePath = tree.path(current);
  function branch(id: number, depth: number): React.ReactNode {
    const children = tree.children.get(id) ?? [];
    const limit = limits.get(id) ?? shortcutPage;
    const rows = children.slice(0, limit);
    // A direct search can open an item beyond the first page of shortcuts.
    const activeChild = activePath[depth + 1];
    if (activeChild?.parent === id && !rows.includes(activeChild)) rows.push(activeChild);
    return <>{rows.map((folder) => {
      const canExpand = tree.children.has(folder.id);
      const isOpen = expanded.has(folder.id);
      return (
        <li key={folder.id}>
          <div className={`vd-tree-row${highlighted === folder.id ? " is-target" : ""}`}
            data-vd-dest={folder.id} style={{ paddingLeft: Math.min(depth, 4) * 11 }}>
            {canExpand ? (
              <button className="vd-tree-toggle" aria-label={`${isOpen ? "Collapse" : "Expand"} ${folder.name}`}
                aria-expanded={isOpen} onClick={() => {
                  const updated = new Set(expanded);
                  if (isOpen) updated.delete(folder.id);
                  else updated.add(folder.id);
                  setExpanded(updated);
                }}><ChevronRight size={13} /></button>
            ) : <span />}
            <button className="vd-tree-folder" aria-current={current === folder.id ? "page" : undefined}
              title={tree.pathName(folder.id)} onClick={() => openFolder(folder.id)}>
              <FileIcon category="folder" /><span>{folder.name}</span>
            </button>
          </div>
          {canExpand && isOpen && <ul>{branch(folder.id, depth + 1)}</ul>}
        </li>
      );
    })}
      {rows.length < children.length && <li>
        <button className="vd-text-button" onClick={() =>
          setLimits(previous => new Map(previous).set(id, limit + shortcutPage))}>More shortcuts</button>
      </li>}
    </>;
  }

  return <nav className="vd-tree" aria-label="Folders"><h2>Folders</h2><ul>{branch(0, 0)}</ul></nav>;
}

const titles = {
  mkdir: "New folder", rename: "Rename folder", move: "Move to", remove: "Move folder to Trash?", manage: "Folder options",
};
const confirm = { mkdir: "Create folder", rename: "Rename", move: "Move here", remove: "Move to Trash" };

export function FolderDialog({ action, change, close, tree, busy, run, description }: {
  description?: string;
  action: FolderAction;
  change: (next: FolderAction) => void;
  close: (saved?: boolean) => void;
  tree: Tree;
  busy: boolean;
  run: Run;
}) {
  const item = action.kind === "mkdir" ? undefined : action.item;
  const [name, setName] = useState(action.kind === "rename" ? action.item.name : "");
  const [destination, setDestination] = useState(0);
  const [destinationLimit, setDestinationLimit] = useState(shortcutPage);
  const choices = tree.children.get(destination) ?? [];
  function browse(id: number) {
    setDestination(id);
    setDestinationLimit(shortcutPage);
    setError("");
    dialog.current?.querySelector(".vd-destinations")?.scrollTo({ top: 0 });
  }
  const [error, setError] = useState("");
  const dialog = useRef<HTMLDivElement>(null);
  const parent = action.kind === "mkdir" ? action.parent : action.item.parent;


  useEffect(() => {
    const previous = document.activeElement as HTMLElement;
    const input = dialog.current?.querySelector("input");
    if (input) {
      input.focus();
      input.select();
    } else dialog.current?.focus();
    return () => previous.focus();
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || action.kind === "manage") return;
    let result;
    if (action.kind === "mkdir") {
      result = await run("mkdir", { parent: String(parent), name });
    } else {
      const id = String(action.item.id);
      if (action.kind === "move") {
        result = await run("size" in action.item ? "move_file" : "move_folder", { id, parent: String(destination) });
      } else {
        result = await run(action.kind === "rename" ? "rename" : "trash_folder", { id, name });
      }
    }
    if (result?.ok) close(true);
    else setError(result?.message || "Couldn’t save. Please try again.");
  }

  return (
    <div className="vd-overlay" onMouseDown={(event) => {
      if (!busy && event.target === event.currentTarget) close();
    }}>
      <div ref={dialog} role="dialog" aria-modal="true" aria-labelledby="folder-title" className="vd-folder-dialog"
        tabIndex={-1} onKeyDown={(event) => {
          if (event.key === "Escape" && !busy) close();
          if (event.key !== "Tab") return;
          const focusable = dialog.current?.querySelectorAll<HTMLElement>("button:enabled, input:enabled");
          if (!focusable?.length) return;
          const first = focusable[0];
          const last = focusable[focusable.length - 1];
          if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog.current)) {
            last.focus();
            event.preventDefault();
          } else if (!event.shiftKey && document.activeElement === last) {
            first.focus();
            event.preventDefault();
          }
        }}>
        <header>
          {action.kind === "mkdir" ? <FolderPlus size={23} /> : <FileIcon category="folder" size="sm" />}
          <h2 id="folder-title">{titles[action.kind]}</h2>
          <button className="vd-icon" disabled={busy} aria-label="Close" onClick={() => close()}><X size={18} /></button>
        </header>
        <p className="vd-dialog-path">{item?.name ?? tree.pathName(parent)}</p>
        {action.kind === "manage" ? (
          <div className="vd-options">
            <button onClick={() => change({ kind: "rename", item: action.item })}><Pencil size={16} /> Rename</button>
            <button onClick={() => change({ kind: "move", item: action.item })}><FolderInput size={16} /> Move to…</button>
            <button className="vd-remove"
              onClick={() => change({ kind: "remove", item: action.item })}><Trash2 size={16} /> Delete folder…</button>
          </div>
        ) : (
          <form onSubmit={submit}>
            {action.kind === "remove" && <>
              <strong>{description}</strong>
              <p>The folder and everything inside it will move to Trash. You can restore it later. The originals in Finder stay on your Mac.</p>
            </>}
            {(action.kind === "mkdir" || action.kind === "rename") && (
              <label className="vd-field">Folder name
                <input className="vd-input" required maxLength={255} placeholder="Untitled folder"
                  value={name} disabled={busy} onChange={(event) => { setName(event.target.value); setError(""); }} />
              </label>
            )}
            {action.kind === "move" && (
              <>
                <div className="vd-destination">
                  <button type="button" className="vd-icon" aria-label="Up one folder" disabled={!destination}
                    onClick={() => browse(tree.byId.get(destination)?.parent ?? 0)}><ArrowLeft size={16} /></button>
                  <HardDrive size={15} /><span>{tree.pathName(destination)}</span>
                </div>
                <div className="vd-options vd-destinations">
                  {choices.slice(0, destinationLimit).map((folder) => (
                    <button type="button" key={folder.id} disabled={folder.id === action.item.id}
                      onClick={() => browse(folder.id)}>
                      <FileIcon category="folder" /><span>{folder.name}</span><ChevronRight size={15} />
                    </button>
                  ))}
                  {choices.length > destinationLimit && (
                    <button type="button" onClick={() => setDestinationLimit(destinationLimit + shortcutPage)}>More destinations</button>
                  )}
                  {!tree.children.has(destination) && <p>No subfolders</p>}
                </div>
              </>
            )}
            {error && <p className="vd-folder-error" role="alert">{error}</p>}
            <footer>
              <button type="button" className="vd-control" disabled={busy} onClick={() => close()}>Cancel</button>
              <button type="submit" className="vd-button vd-primary" disabled={busy ||
                (action.kind === "move" && destination === parent) ||
                (action.kind !== "move" && action.kind !== "remove" && !name.trim())}>
                {busy ? "Saving…" : confirm[action.kind]}
              </button>
            </footer>
          </form>
        )}
      </div>
    </div>
  );
}
