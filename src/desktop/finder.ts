import { request, sendDrop } from "./vaultApi";

type Source = File | FileSystemEntry;
type Upload = { source: Source; parent: number; unreadable?: boolean };
type Progress = (message: string) => void;
export type UploadFiles = (sources: Source[], parent: number) => Promise<boolean>;

// Access to the drag data store expires when the drop handler returns.
// Snapshot all root entries now. Read their contents lazily during import.
export function captureDrop(transfer: DataTransfer): Source[] {
  const items = Array.from(transfer.items || []).filter(item => item.kind === "file");
  if (!items.length) return Array.from(transfer.files);
  return items.map((item, i) => {
    let entry: FileSystemEntry | null = null;
    try { entry = item.webkitGetAsEntry?.() ?? null; } catch { /* Try a plain File. */ }
    const file = entry?.isDirectory ? entry : item.getAsFile() ?? entry ?? transfer.files[i];
    if (!file) throw Error("No readable file");
    return file;
  });
}

function getFile(source: Source) {
  if (source instanceof File) return Promise.resolve(source);
  return new Promise<File>((resolve, reject) => (source as FileSystemFileEntry).file(resolve, reject));
}

async function scan(roots: Source[], progress: Progress) {
  const items: Upload[] = roots.map(source => ({ source, parent: -1 }));
  const skipped: string[] = [];
  // A directory reader can return many batches. Only an empty batch means EOF.
  for (let i = 0; i < items.length; i++) {
    const {source} = items[i];
    if (source instanceof File || !source.isDirectory) continue;
    progress("Reading folder · " + source.name);
    const start = items.length;
    try {
      const reader = (source as FileSystemDirectoryEntry).createReader();
      while (true) {
        const batch = await new Promise<FileSystemEntry[]>((resolve, reject) =>
          reader.readEntries(resolve, reject));
        if (!batch.length) break;
        for (const child of batch) items.push({source:child, parent:i});
      }
    } catch {
      items.length = start;
      skipped.push(source.name);
      items[i].unreadable = true;
    }
  }
  return {items, skipped};
}

export async function importDrop(roots: Source[], destination: number, progress: Progress) {
  const {items, skipped} = await scan(roots, progress);
  const folders = new Map([[-1, destination]]);
  let completed = 0;
  let failure = "";
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (item.unreadable) continue;
    const parent = folders.get(item.parent);
    const source = item.source;
    if (parent === undefined) {
      skipped.push(source.name);
      continue;
    }
    const update = (text: string) => progress(`${text} · ${i + 1} of ${items.length} · ${source.name}`);
    if (!(source instanceof File) && source.isDirectory) {
      update("Creating folder");
      const result = await request("import_folder", { parent: String(parent), name: source.name });
      if ("folder" in result) {
        folders.set(i, result.folder);
        continue;
      }
      failure = "phase" in result ? result.message : "Folder could not be created.";
      break;
    }
    let file: File;
    try {
      file = await getFile(source);
      // Some WebKit versions expose inaccessible directories as zero-byte files.
      if (!file.size) await file.slice(0, 1).arrayBuffer();
    } catch {
      skipped.push(source.name);
      continue;
    }
    update("Encrypting");
    const result = await sendDrop(file, parent, update);
    if ("phase" in result) {
      if (result.reason === "size") {
        skipped.push(file.name + " (over Telegram’s size limit)");
        continue;
      }
      failure = `Stopped at ${file.name}. ${result.message}`;
      break;
    }
    completed++;
  }
  const dirs = folders.size - 1;
  const names = [];
  if (completed) names.push(completed + (completed === 1 ? " file" : " files"));
  if (dirs) names.push(dirs + (dirs === 1 ? " folder" : " folders"));
  let message = names.length ? names.join(" and ") + " encrypted and uploaded." : "Nothing uploaded.";
  if (skipped.length) message += ` Skipped ${skipped.length}. ${skipped.slice(0,3).join(" · ")}`;
  if (failure) message += " " + failure;
  return {ok: !failure && !skipped.length, message, changed: names.length > 0};
}
