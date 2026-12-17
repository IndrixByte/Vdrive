import type { SignInPhase } from "./TelegramSignIn";

export type Folder = { id: number; parent: number; name: string; date: string };
export type Entry = Folder & { size: number; created?: number; modified?: number };
export type Trashed = { id: number; name: string; deleted: string; size: number; count: number; subfolders: number; revision: string };
export type TelegramProfile = { id: number; username: string; display_name: string; phone: string };
export type VaultState = {
  phase: SignInPhase | "ready";
  files: Entry[];
  folders: Folder[];
  trash?: Trashed[];
  message: string;
  ok: boolean;
  reason?: "size";
  profile?: TelegramProfile;
};

type Acknowledgement = { ok: true; token: string } | {ok: true; folder: number} | {ok: true; uploaded: true};
type Args = Record<string, string>;
export type Run = (op: string, args?: Args) => Promise<VaultState | undefined>;

declare global {
  interface Window {
    pywebview?: {
      api: {
        pick?: (kind: string, parent: string) => Promise<{ticket?: string; error?: string}>;
        request: (op: string, args: Args) => Promise<VaultState | Acknowledgement>;
      };
    };
  }
}

export async function request(op: string, args: Args) {
  if (!window.pywebview?.api.request) throw Error("Desktop connection unavailable");
  return window.pywebview.api.request(op, args);
}

export async function requestState(op: string, args: Args) {
  const result = await request(op, args);
  if (!("phase" in result)) throw Error("Incomplete desktop response");
  return result;
}

// WebKit grants access to the dropped File objects, without requiring local paths.
// Wait for each block to be encrypted before reading the next one.
const blockSize = 1024 * 1024;

function readBlock(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reader.onabort = () => reject(new Error("Cannot read this file"));
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.readAsDataURL(blob);
  });
}

export async function sendDrop(file: File, parent: number, progress: (label: string) => void) {
  const start = await request("drop_start", {
    parent: String(parent), name: file.name, size: String(file.size), modified: String(file.lastModified || 0),
  });
  if ("phase" in start) return start;
  if (!("token" in start)) throw Error("No upload token");
  const token = start.token;
  try {
    for (let offset = 0; offset < file.size; offset += blockSize) {
      const data = await readBlock(file.slice(offset, offset + blockSize));
      const result = await request("drop_part", { token, offset: String(offset), data });
      if ("phase" in result) return result;
      progress(`Encrypting ${Math.floor(100 * Math.min(file.size, offset + blockSize) / file.size)}%`);
    }
    progress("Uploading");
    const response = await request("drop_finish", { token, compact: "1" });
    if (!("phase" in response) && !("uploaded" in response)) throw Error("Incomplete response");
    return response;
  } catch (error) {
    await request("drop_cancel", { token }).catch(() => undefined);
    throw error;
  }
}
