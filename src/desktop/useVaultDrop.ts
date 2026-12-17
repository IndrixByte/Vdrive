import { captureDrop, type UploadFiles } from "./finder";
import { useEffect, useRef, useState, type DragEvent as ReactDragEvent } from "react";
import type { Item } from "./Folders";
import type { Run } from "./vaultApi";

type DropOptions = {
  busy: boolean;
  canUpload: boolean;
  current: number;
  run: Run;
  uploadFiles: UploadFiles;
  onUploaded: (folder: number) => void;
};

function destination(target: EventTarget | null) {
  const zone = target instanceof Element ? target.closest<HTMLElement>("[data-vd-dest]") : null;
  return zone ? Number(zone.dataset.vdDest) : undefined;
}

export function useVaultDrop({ busy, canUpload, current, run, uploadFiles, onUploaded }: DropOptions) {
  const dragged = useRef<Item | null>(null);
  const [target, setTarget] = useState<number>();
  const [external, setExternal] = useState(false);
  const [notice, setNotice] = useState("");
  const depth = useRef(0);

  function startMove(event: ReactDragEvent, item: Item) {
    if (busy) {
      event.preventDefault();
      return;
    }
    dragged.current = item;
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("application/x-vdrive-item", String(item.id));
  }

  useEffect(() => {
    function reset() {
      depth.current = 0;
      setTarget(undefined);
      setExternal(false);
      dragged.current = null;
    }

    function enter() {
      depth.current++;
    }

    function leave() {
      depth.current = Math.max(0, depth.current - 1);
      if (!depth.current) {
        setTarget(undefined);
        setExternal(false);
      }
    }

    function over(event: DragEvent) {
      event.preventDefault();
      const transfer = event.dataTransfer;
      if (!transfer) return;
      const local = dragged.current;
      const fromFinder = !local && Array.from(transfer.types).includes("Files");
      if (local ? busy : !fromFinder || !canUpload) {
        transfer.dropEffect = "none";
        return;
      }
      const id = destination(event.target) ?? (local ? undefined : current);
      const invalid = id === undefined || (local && (id === local.parent || id === local.id));
      transfer.dropEffect = invalid ? "none" : local ? "move" : "copy";
      setTarget(invalid ? undefined : id);
      setExternal(fromFinder);
    }

    async function drop(event: DragEvent) {
      event.preventDefault();
      const local = dragged.current;
      const parent = destination(event.target) ?? (local ? undefined : current);
      reset();
      if ((local ? busy : !canUpload) || parent === undefined || !event.dataTransfer) return;
      setNotice("");
      if (local) {
        if (local.parent !== parent && local.id !== parent) {
          await run("size" in local ? "move_file" : "move_folder", { id: String(local.id), parent: String(parent) });
        }
        return;
      }
      try {
        const roots = captureDrop(event.dataTransfer);
        if (!roots.length) {
          setNotice("No readable items. Try Add file or Upload folder.");
          return;
        }
        if (await uploadFiles(roots, parent)) onUploaded(parent);
      } catch {
        setNotice("Couldn’t read the drop. Try Upload folder or Add file.");
      }
    }

    window.addEventListener("dragenter", enter);
    window.addEventListener("dragleave", leave);
    window.addEventListener("dragover", over);
    window.addEventListener("drop", drop);
    window.addEventListener("dragend", reset);
    window.addEventListener("blur", reset);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("dragover", over);
      window.removeEventListener("drop", drop);
      window.removeEventListener("dragend", reset);
      window.removeEventListener("blur", reset);
    };
  }, [busy, canUpload, current, run, uploadFiles, onUploaded]);

  useEffect(() => {
    if (busy) setNotice("");
  }, [busy]);

  return { startMove, target, external, notice };
}
