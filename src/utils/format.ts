import type { DriveItem, FileCategory } from "../types/drive";

export function formatBytes(bytes: number): string {
  if (bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1,
  );
  const value = bytes / 1024 ** index;
  const decimals = index === 0 ? 0 : value >= 100 ? 0 : value >= 10 ? 1 : 2;
  return `${Number(value.toFixed(decimals))} ${units[index]}`;
}

export function formatDateLabel(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Unknown";

  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60_000);
  const diffHours = Math.floor(diffMs / 3_600_000);
  const diffDays = Math.floor(diffMs / 86_400_000);

  if (diffMins >= 0 && diffMins < 1) return "Just now";
  if (diffMins >= 1 && diffMins < 60) return `${diffMins}m ago`;
  if (diffHours >= 1 && diffHours < 24) return `${diffHours}h ago`;
  if (diffDays === 1) return "Yesterday";
  if (diffDays > 1 && diffDays < 7) return `${diffDays}d ago`;

  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: date.getFullYear() !== now.getFullYear() ? "numeric" : undefined,
  });
}

export function formatFullDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Unknown";
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

const DOCUMENT_EXTS = new Set([
  "pdf",
  "doc",
  "docx",
  "txt",
  "md",
  "rtf",
  "csv",
  "xlsx",
  "pptx",
  "pages",
  "key",
]);
const IMAGE_EXTS = new Set([
  "png",
  "jpg",
  "jpeg",
  "webp",
  "gif",
  "svg",
  "fig",
  "heic",
  "raw",
]);
const VIDEO_EXTS = new Set(["mp4", "mov", "mkv", "webm", "avi"]);
const AUDIO_EXTS = new Set(["mp3", "wav", "flac", "aac", "m4a", "ogg"]);
const ARCHIVE_EXTS = new Set(["zip", "tar", "gz", "7z", "rar", "dmg", "pkg"]);
const CODE_EXTS = new Set([
  "ts",
  "tsx",
  "js",
  "jsx",
  "rs",
  "py",
  "json",
  "toml",
  "yaml",
  "yml",
  "sql",
  "css",
  "html",
  "sh",
]);

export function inferFileCategory(filename: string): {
  category: FileCategory;
  extension?: string;
} {
  const lastDot = filename.lastIndexOf(".");
  if (lastDot <= 0 || lastDot === filename.length - 1) {
    return { category: "other" };
  }
  const ext = filename.slice(lastDot + 1).toLowerCase();
  if (DOCUMENT_EXTS.has(ext)) return { category: "document", extension: ext };
  if (IMAGE_EXTS.has(ext)) return { category: "image", extension: ext };
  if (VIDEO_EXTS.has(ext)) return { category: "video", extension: ext };
  if (AUDIO_EXTS.has(ext)) return { category: "audio", extension: ext };
  if (ARCHIVE_EXTS.has(ext)) return { category: "archive", extension: ext };
  if (CODE_EXTS.has(ext)) return { category: "code", extension: ext };
  return { category: "other", extension: ext };
}

export function getCategoryLabel(category: FileCategory): string {
  switch (category) {
    case "folder":
      return "Folder";
    case "document":
      return "Document";
    case "image":
      return "Image";
    case "video":
      return "Video";
    case "audio":
      return "Audio";
    case "archive":
      return "Archive";
    case "code":
      return "Code";
    case "other":
      return "File";
  }
}

type FolderStats = { totalBytes: number; itemCount: number };

// App state uses immutable arrays. Reuse one index across sorting, cards,
// and details until the items change. Obsolete snapshots can be collected.
const folderIndexes = new WeakMap<DriveItem[], Map<string, FolderStats>>();

function indexFolders(items: DriveItem[]) {
  const stats = new Map<string, FolderStats>();
  const parents = new Map<string, string>();
  const pending = new Map<string, number>();
  for (const item of items) {
    if (item.category !== "folder") continue;
    stats.set(item.id, { totalBytes: 0, itemCount: 0 });
    pending.set(item.id, 0);
  }
  for (const item of items) {
    if (item.trashed || !item.parentId) continue;
    const parent = stats.get(item.parentId);
    if (!parent) continue;
    parent.itemCount++;
    if (item.category === "folder") {
      parents.set(item.id, item.parentId);
      pending.set(item.parentId, pending.get(item.parentId)! + 1);
    } else {
      parent.totalBytes += item.sizeBytes;
    }
  }
  // Propagate each child's bytes exactly once, from leaves up to roots.
  const ready = [...stats.keys()].filter((id) => pending.get(id) === 0);
  while (ready.length) {
    const id = ready.pop()!;
    const parent = parents.get(id);
    if (!parent) continue;
    stats.get(parent)!.totalBytes += stats.get(id)!.totalBytes;
    const remaining = pending.get(parent)! - 1;
    pending.set(parent, remaining);
    if (!remaining) ready.push(parent);
  }
  return stats;
}

export function getFolderStats(
  items: DriveItem[],
  folderId: string,
): FolderStats {
  let index = folderIndexes.get(items);
  if (!index) {
    index = indexFolders(items);
    folderIndexes.set(items, index);
  }
  return index.get(folderId) ?? { totalBytes: 0, itemCount: 0 };
}

export function getBreadcrumbs(
  items: DriveItem[],
  folderId: string | null,
): Array<{ id: string | null; name: string }> {
  const trail: Array<{ id: string | null; name: string }> = [];
  let currentId = folderId;
  const visited = new Set<string>();

  while (currentId) {
    if (visited.has(currentId)) break;
    visited.add(currentId);
    const folder = items.find(
      (item) => item.id === currentId && item.category === "folder",
    );
    if (!folder) break;
    trail.unshift({ id: folder.id, name: folder.name });
    currentId = folder.parentId;
  }

  trail.unshift({ id: null, name: "My Drive" });
  return trail;
}

export function getFolderPathLabel(
  items: DriveItem[],
  parentId: string | null,
): string {
  if (!parentId) return "My Drive";
  const trail = getBreadcrumbs(items, parentId);
  return trail.map((crumb) => crumb.name).join(" / ");
}
