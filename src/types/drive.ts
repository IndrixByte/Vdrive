export type NavSection =
  | "overview"
  | "my-drive"
  | "recent"
  | "starred"
  | "shared"
  | "trash"
  | "settings";

export type ViewMode = "grid" | "list";

export type SortKey = "name" | "modifiedAt" | "size" | "kind";

export type SortDirection = "asc" | "desc";

export type FileCategory =
  | "folder"
  | "document"
  | "image"
  | "video"
  | "audio"
  | "archive"
  | "code"
  | "other";

export interface DriveItem {
  id: string;
  parentId: string | null;
  name: string;
  category: FileCategory;
  extension?: string;
  sizeBytes: number;
  modifiedAt: string;
  starred: boolean;
  shared: boolean;
  trashed: boolean;
  sharedWith?: string;
  owner: string;
  isSuggested?: boolean;
  previewNote?: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  detail: string;
  time: string;
  read: boolean;
  tone: "cyan" | "purple" | "neutral";
}

export interface ToastNotice {
  id: string;
  title: string;
  description?: string;
  tone: "cyan" | "purple" | "neutral";
}

export interface ContextMenuState {
  item: DriveItem;
  x: number;
  y: number;
}
