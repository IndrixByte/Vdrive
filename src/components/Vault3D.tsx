import { VaultArtwork } from "./VaultArtwork";
import { FolderPlus, HardDrive, Upload } from "lucide-react";
import { formatBytes } from "../utils/format";

export interface VaultSegment {
  id: string;
  label: string;
  bytes: number;
  color: string;
}

interface Vault3DProps {
  usedBytes: number;
  totalFiles: number;
  totalFolders: number;
  segments: VaultSegment[];
  onNavigateMyDrive: () => void;
  onNewFolder: () => void;
  busy?: boolean;
  cloud?: boolean;
}

export function Vault3D({
  usedBytes,
  totalFiles,
  totalFolders,
  segments,
  onNavigateMyDrive,
  onNewFolder,
  cloud = false,
  busy = false,
}: Vault3DProps) {
  const capacity = Math.max(usedBytes, 1);
  return (
    <section className="vault" aria-label="File breakdown">
      <div className="vault-copy">
        <div className="vault-caption">
          <HardDrive size={16} /> {cloud ? "Telegram vault" : "File overview"}
        </div>
        <div className="vault-value">
          {formatBytes(usedBytes)}{" "}
          <small>{cloud ? "encrypted" : "in preview"}</small>
        </div>
        <div className="vault-meta">
          {totalFiles} files · {!cloud && totalFolders + " folders · "}{" "}
          {cloud ? "Saved Messages" : "Sample workspace"}
        </div>
        <div className="usage-bar" aria-hidden="true">
          {segments.map((s) => (
            <i
              key={s.id}
              style={{
                width: `${(100 * s.bytes) / capacity}%`,
                background: s.color,
              }}
            />
          ))}
        </div>
        <div className="usage-key">
          {segments.map((s) => (
            <div key={s.id}>
              <i style={{ background: s.color }} />
              {s.label}
              <strong>{formatBytes(s.bytes)}</strong>
            </div>
          ))}
        </div>
      </div>
      <button
        type="button"
        className="vault-art"
        aria-label={cloud ? "Browse files" : "Open My Drive"}
        title={cloud ? "Browse files" : "Open My Drive"}
        onClick={onNavigateMyDrive}
      >
        <VaultArtwork />
      </button>
      <button
        type="button"
        disabled={busy}
        className={
          cloud ? "btn-primary new-folder" : "btn-secondary new-folder"
        }
        onClick={onNewFolder}
      >
        {cloud ? <Upload size={16} /> : <FolderPlus size={16} />}
        {cloud ? "Add file" : "New folder"}
      </button>
    </section>
  );
}
