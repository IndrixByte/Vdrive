import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  FolderOpen,
  Info,
  Pencil,
  RotateCcw,
  Star,
  Trash2,
} from "lucide-react";
import { ContextMenuState, DriveItem } from "../types/drive";

interface ContextMenuProps {
  menu: ContextMenuState | null;
  onClose: () => void;
  onOpen: (item: DriveItem) => void;
  onToggleStar: (item: DriveItem) => void;
  onRename: (item: DriveItem) => void;
  onDetails: (item: DriveItem) => void;
  onMoveToTrash: (item: DriveItem) => void;
  onRestore: (item: DriveItem) => void;
  onDeleteForever: (item: DriveItem) => void;
}

export function ContextMenu({
  menu,
  onClose,
  onOpen,
  onToggleStar,
  onRename,
  onDetails,
  onMoveToTrash,
  onRestore,
  onDeleteForever,
}: ContextMenuProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{ left: number; top: number }>({
    left: 0,
    top: 0,
  });

  useLayoutEffect(() => {
    if (!menu) return;
    const width = ref.current?.offsetWidth ?? 202;
    const height = ref.current?.offsetHeight ?? 210;
    const left = Math.min(menu.x, window.innerWidth - width - 12);
    const top = Math.min(menu.y, window.innerHeight - height - 12);
    setCoords({ left: Math.max(8, left), top: Math.max(8, top) });
  }, [menu]);

  useEffect(() => {
    if (!menu) return;
    const handleOutside = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) {
        onClose();
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("mousedown", handleOutside);
    window.addEventListener("keydown", handleKey);
    window.addEventListener("scroll", onClose, true);
    window.addEventListener("resize", onClose);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("keydown", handleKey);
      window.removeEventListener("scroll", onClose, true);
      window.removeEventListener("resize", onClose);
    };
  }, [menu, onClose]);

  return (
    <AnimatePresence>
      {menu && (
        <motion.div
          ref={ref}
          initial={{ opacity: 0, scale: 0.94, y: -4 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: -3 }}
          transition={{ duration: 0.13, ease: [0.22, 1, 0.36, 1] }}
          className="context-menu"
          style={{ left: coords.left, top: coords.top }}
          role="menu"
        >
          {menu.item.trashed ? (
            <>
              <button
                type="button"
                className="context-menu-item"
                onClick={() => {
                  onRestore(menu.item);
                  onClose();
                }}
              >
                <RotateCcw size={14} />
                <span>Restore</span>
              </button>
              <button
                type="button"
                className="context-menu-item"
                onClick={() => {
                  onDetails(menu.item);
                  onClose();
                }}
              >
                <Info size={14} />
                <span>Details</span>
              </button>
              <div className="context-menu-sep" />
              <button
                type="button"
                className="context-menu-item is-danger"
                onClick={() => {
                  onDeleteForever(menu.item);
                  onClose();
                }}
              >
                <Trash2 size={14} />
                <span>Delete permanently</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="context-menu-item"
                onClick={() => {
                  onOpen(menu.item);
                  onClose();
                }}
              >
                <FolderOpen size={14} />
                <span>
                  {menu.item.category === "folder" ? "Open folder" : "Preview"}
                </span>
              </button>
              <button
                type="button"
                className="context-menu-item"
                onClick={() => {
                  onToggleStar(menu.item);
                  onClose();
                }}
              >
                <Star size={14} />
                <span>
                  {menu.item.starred ? "Remove from Starred" : "Add to Starred"}
                </span>
              </button>
              <button
                type="button"
                className="context-menu-item"
                onClick={() => {
                  onRename(menu.item);
                  onClose();
                }}
              >
                <Pencil size={14} />
                <span>Rename</span>
              </button>
              <button
                type="button"
                className="context-menu-item"
                onClick={() => {
                  onDetails(menu.item);
                  onClose();
                }}
              >
                <Info size={14} />
                <span>Details</span>
              </button>
              <div className="context-menu-sep" />
              <button
                type="button"
                className="context-menu-item is-danger"
                onClick={() => {
                  onMoveToTrash(menu.item);
                  onClose();
                }}
              >
                <Trash2 size={14} />
                <span>Move to Trash</span>
              </button>
            </>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
