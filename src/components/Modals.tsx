import { FormEvent, useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Info, ShieldAlert, Star, Users, X } from "lucide-react";
import { DriveItem } from "../types/drive";
import {
  formatBytes,
  formatFullDate,
  getCategoryLabel,
  getFolderPathLabel,
  getFolderStats,
} from "../utils/format";
import { FileIcon } from "./FileIcon";

interface NewFolderModalProps {
  open: boolean;
  onClose: () => void;
  onCreate: (name: string) => void;
}

export function NewFolderModal({
  open,
  onClose,
  onCreate,
}: NewFolderModalProps) {
  const [name, setName] = useState("");

  useEffect(() => {
    if (open) setName("");
  }, [open]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    onCreate(trimmed);
    onClose();
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="modal-backdrop"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="modal-panel"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-label="Create new folder"
          >
            <div className="modal-header">
              <h3>New Folder</h3>
              <button
                type="button"
                className="icon-btn"
                onClick={onClose}
                aria-label="Close modal"
              >
                <X size={15} />
              </button>
            </div>
            <form onSubmit={handleSubmit}>
              <label className="modal-label" htmlFor="new-folder-name">
                Folder name
              </label>
              <input
                id="new-folder-name"
                type="text"
                className="modal-input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Client Deliverables"
                autoFocus
              />
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={onClose}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-primary"
                  disabled={!name.trim()}
                >
                  Create Folder
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

interface RenameModalProps {
  item: DriveItem | null;
  onClose: () => void;
  onConfirm: (id: string, nextName: string) => void;
}

export function RenameModal({ item, onClose, onConfirm }: RenameModalProps) {
  const [name, setName] = useState("");

  useEffect(() => {
    if (item) setName(item.name);
  }, [item]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!item) return;
    const trimmed = name.trim();
    if (!trimmed) return;
    onConfirm(item.id, trimmed);
    onClose();
  };

  return (
    <AnimatePresence>
      {item && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="modal-backdrop"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="modal-panel"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-label="Rename item"
          >
            <div className="modal-header">
              <h3>Rename {item.category === "folder" ? "Folder" : "File"}</h3>
              <button
                type="button"
                className="icon-btn"
                onClick={onClose}
                aria-label="Close modal"
              >
                <X size={15} />
              </button>
            </div>
            <form onSubmit={handleSubmit}>
              <label className="modal-label" htmlFor="rename-item-input">
                New name
              </label>
              <input
                id="rename-item-input"
                type="text"
                className="modal-input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoFocus
              />
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={onClose}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-primary"
                  disabled={!name.trim() || name.trim() === item.name}
                >
                  Save Name
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

interface FileDetailModalProps {
  item: DriveItem | null;
  allItems: DriveItem[];
  onClose: () => void;
  onToggleStar: (item: DriveItem) => void;
}

export function FileDetailModal({
  item,
  allItems,
  onClose,
  onToggleStar,
}: FileDetailModalProps) {
  useEffect(() => {
    if (!item) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [item, onClose]);

  const sizeBytes =
    item && item.category === "folder"
      ? getFolderStats(allItems, item.id).totalBytes
      : (item?.sizeBytes ?? 0);

  return (
    <AnimatePresence>
      {item && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="modal-backdrop"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="modal-panel detail-modal"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-label="Item details"
          >
            <div className="modal-header">
              <div className="detail-title-row">
                <FileIcon category={item.category} size="md" />
                <div>
                  <h3>{item.name}</h3>
                  <span className="detail-sub">
                    {getCategoryLabel(item.category)}
                    {item.extension ? ` · ${item.extension.toUpperCase()}` : ""}
                  </span>
                </div>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={onClose}
                aria-label="Close details"
              >
                <X size={15} />
              </button>
            </div>

            <div className="detail-preview-box">
              <Info size={18} className="accent-cyan" />
              <div>
                <strong>Local Preview Mode</strong>
                <p>
                  {item.previewNote ||
                    "This is a sample entry. Open the desktop app to encrypt and store real files."}
                </p>
              </div>
            </div>

            <dl className="detail-meta-grid">
              <div>
                <dt>Location</dt>
                <dd>{getFolderPathLabel(allItems, item.parentId)}</dd>
              </div>
              <div>
                <dt>Size</dt>
                <dd>{formatBytes(sizeBytes)}</dd>
              </div>
              <div>
                <dt>Modified</dt>
                <dd>{formatFullDate(item.modifiedAt)}</dd>
              </div>
              <div>
                <dt>Owner</dt>
                <dd>{item.owner}</dd>
              </div>
              <div>
                <dt>Sharing</dt>
                <dd className="detail-inline-val">
                  {item.shared ? (
                    <>
                      <Users size={13} className="accent-purple" />
                      <span>{item.sharedWith || "Shared"}</span>
                    </>
                  ) : (
                    "Private (Local preview)"
                  )}
                </dd>
              </div>
              <div>
                <dt>Encryption</dt>
                <dd className="detail-inline-val">
                  <ShieldAlert size={13} className="accent-cyan" />
                  <span>Pending setup</span>
                </dd>
              </div>
            </dl>

            <div className="modal-footer">
              {!item.trashed && (
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => onToggleStar(item)}
                >
                  <Star
                    size={14}
                    fill={item.starred ? "currentColor" : "none"}
                  />
                  <span>{item.starred ? "Starred" : "Add Star"}</span>
                </button>
              )}
              <button type="button" className="btn-primary" onClick={onClose}>
                Done
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
