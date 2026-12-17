import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { ChevronLeft, Lock, LogOut, X } from "lucide-react";
import { TelegramSignIn } from "./desktop/TelegramSignIn";
import { VaultBrowser } from "./desktop/VaultBrowser";
import cloudLogo from "./assets/vcloud.webp?inline";
import { importDrop, type UploadFiles } from "./desktop/finder";
import { requestState, type VaultState } from "./desktop/vaultApi";
import "./styles/desktop.css";
import "./styles/depth.css";
import "./styles/library.css";

const progress: Record<string, string> = {
  trash_folder: "Moving folder to Trash…",
  restore_folder: "Restoring folder…",
  purge_folder: "Checking and deleting encrypted files…",
  download: "Downloading and verifying…",
  refresh: "Refreshing files…",
  mkdir: "Creating folder…",
  move_file: "Moving file…",
  move_folder: "Moving folder…",
};

// Only this small status node subscribes to per-block transfer progress.
// The file grid and folder tree need a new snapshot only after a file finishes.
function transferStatus() {
  let current = "";
  const listeners = new Set<() => void>();
  function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }
  function Status() {
    return useSyncExternalStore(subscribe, () => current);
  }
  return {
    node: <Status />,
    update(label: string) {
      if (current === label) return;
      current = label;
      listeners.forEach(listener => listener());
    },
  };
}

export default function CloudApp() {
  const [state, setState] = useState<VaultState>({
    phase: "login", files: [], folders: [], message: "", ok: true,
  });
  const { phase, files, folders, message } = state;
  const [busy, setBusy] = useState<ReactNode>("");
  const [lockConfirm, setLockConfirm] = useState(false);
  const pending = useRef(false);
  const deletionPoll = useRef<number | undefined>(undefined);
  const verifying = phase === "code" || phase === "two";

  useEffect(() => {
    if (phase !== "ready") return;
    const timer = window.setInterval(async () => {
      if (pending.current || picker.current || writing.current) return;
      try {
        const result = await requestState("deletion_status", {});
        if (result.message) setState(result);
      } catch { /* The next poll will retry without interrupting the vault. */ }
    }, 1200);
    return () => window.clearInterval(timer);
  }, [phase]);

  const [picking, setPicking] = useState(false);
  const picker = useRef(false);
  const [transferring, setTransferring] = useState(false);
  const [waiting, setWaiting] = useState(0);
  type Task = (update: (label: string) => void) => Promise<VaultState>;
  type Order = { task: Task; finish: (result?: VaultState) => void };
  const queue = useRef<Order[]>([]);
  const writing = useRef(false);

  function failure(message: string) {
    setState(previous => ({...previous, ok: false, message}));
  }

  function watchDeletion() {
    if (deletionPoll.current) window.clearTimeout(deletionPoll.current);
    const poll = async () => {
      try {
        const next = await requestState("deletion_status", {});
        if (next.message) setState(next);
        if (/background|deleting|retrying/i.test(next.message)) {
          deletionPoll.current = window.setTimeout(poll, 900);
        } else deletionPoll.current = undefined;
      } catch {
        deletionPoll.current = window.setTimeout(poll, 1500);
      }
    };
    deletionPoll.current = window.setTimeout(poll, 250);
  }

  // The picker never takes the writer lock. Only one order encrypts and
  // writes at a time, including multi-part drops which share a stream.
  async function drain() {
    if (writing.current) return;
    writing.current = pending.current = true;
    setTransferring(true);
    const transfer = transferStatus();
    setBusy(transfer.node);
    let warning = "";
    let last = "";
    const onProgress = (event: Event) => {
      const [index, total, percent] = (event as CustomEvent<number[]>).detail;
      if (index < 0) transfer.update(`Telegram rate limit · retrying in ${-index}s`);
      else if (percent >= 0) transfer.update(`Uploading · ${total > 1 ? index+" of "+total+" · " : ""}${percent}%`);
      else transfer.update(total ? `Encrypting and uploading · ${index} of ${total}` : "Resuming upload…");
    };
    window.addEventListener("vd-import", onProgress);
    try {
      while (queue.current.length) {
        const {task, finish} = queue.current.shift()!;
        setWaiting(queue.current.length);
        try {
          const result = await task(transfer.update);
          setState(result);
          last = result.message;
          if (!result.ok) warning = result.message;
          finish(result);
          if (result.phase !== "ready") {
            queue.current.splice(0).forEach(order => order.finish());
            break;
          }
        } catch {
          warning = "An upload was interrupted. Refresh to check what was saved.";
          last = "";
          finish();
        }
      }
    } finally {
      window.removeEventListener("vd-import", onProgress);
      writing.current = pending.current = false;
      setWaiting(0);
      setTransferring(false);
      setBusy("");
      if (warning && warning !== last) failure([warning, last].filter(Boolean).join(" "));
    }
  }

  function enqueue(task: Task) {
    return new Promise<VaultState | undefined>(finish => {
      queue.current.push({task, finish});
      if (writing.current) setWaiting(queue.current.length);
      else void drain();
    });
  }

  async function run(op: string, args: Record<string, string> = {}) {
    if (op === "cancel_transfer" || op === "stop_transfer" || op === "pause_transfer") {
      try {
        const result = await requestState(op, args);
        setState(result);
        queue.current.splice(0).forEach(order => order.finish());
        return result;
      } catch {
        failure("Couldn’t cancel the transfer. Refresh the vault to check what finished.");
        return;
      }
    }
    if (op === "upload" || op === "upload_folder") {
      if (picker.current || (pending.current && !writing.current)) return;
      const api = window.pywebview?.api;
      if (api?.pick) {
        setPicking(true);
        picker.current = true;
        try {
          const choice = await api.pick(op, args.parent ?? "0");
          if (choice.error) failure(choice.error);
          if (!choice.ticket) return;
          args = {...args, ticket: choice.ticket};
        } catch {
          failure("Couldn’t open the picker. Drop items from Finder instead.");
          return;
        } finally {
          setPicking(false);
          picker.current = false;
        }
      }
      return enqueue(update => {
        update(op === "upload_folder" ? "Reading folders…" : "Encrypting and uploading…");
        return requestState(op, args);
      });
    }
    if (pending.current || picker.current) return;
    pending.current = true;
    setBusy(progress[op] ?? "Working…");
    try {
      const result = await requestState(op, args);
      setState(result);
      if (op === "purge_folder" && result.ok) watchDeletion();
      return result;
    } catch {
      failure("Couldn’t connect to the desktop app. Reopen Vdrive and try again.");
    } finally {
      pending.current = false;
      setBusy("");
    }
  }

  const uploadFiles: UploadFiles = async (batch, parent) => {
    if ((pending.current && !writing.current) || !batch.length) return false;
    let changed = false;
    await enqueue(async update => {
      update("Reading Finder items…");
      let outcome = {ok:false, changed:false, message:"Transfer interrupted. Check the uploaded items."};
      try {
        outcome = await importDrop(batch, parent, update);
        changed = outcome.changed;
      } catch {
        // Request a consistent snapshot even when a dropped item disappears.
      }
      const result = await requestState("snapshot", {});
      return result.ok ? {...result, message: outcome.message, ok: outcome.ok} : result;
    });
    return changed;
  };

  const status = transferring
    ? <span className="transfer-label"><span>{busy}</span>{waiting > 0 && <b>{waiting} queued</b>}</span>
    : picking ? "Choosing items…" : busy || message;
  const brand = (
    <div className="vd-brand">
      <span className="vd-brand-icon"><img src={cloudLogo} draggable={false} alt="" /></span>
      <span>Vdrive</span>
    </div>
  );
  const session = (
    <div className="vd-session-actions">
      {phase === "ready" && (
        <button type="button" className="vd-control" disabled={!!busy || picking} onClick={() => setLockConfirm(true)}>
          <Lock size={15} /> Lock vault
        </button>
      )}
      {phase !== "login" && (
        <button type="button" className="vd-control" disabled={!!busy || picking} onClick={() => run("logout")}>
          {verifying ? <ChevronLeft size={16} /> : <LogOut size={15} />}
          {verifying ? "Back" : "Sign out"}
        </button>
      )}
    </div>
  );
  return (
    <div className="vd-desktop" onDragOver={(event) => event.preventDefault()} onDrop={(event) => event.preventDefault()}>
      {lockConfirm && phase === "ready" && <div className="vd-overlay" onMouseDown={(event) => {
        if (event.target === event.currentTarget) setLockConfirm(false);
      }}>
        <section className="vd-folder-dialog vd-lock-dialog" role="dialog" aria-modal="true" aria-labelledby="lock-title">
          <header>
            <Lock size={23} />
            <h2 id="lock-title">Lock Vdrive vault?</h2>
            <button type="button" className="vd-icon" aria-label="Close" onClick={() => setLockConfirm(false)}><X size={18} /></button>
          </header>
          <p className="vd-dialog-path">Vdrive will clear the vault key and cached file list from this Mac’s temporary memory. Your encrypted files in Telegram Saved Messages will stay there and can be accessed again with your vault passphrase.</p>
          <footer>
            <button type="button" className="vd-control" onClick={() => setLockConfirm(false)}>Cancel</button>
            <button type="button" className="vd-button vd-primary" onClick={() => { setLockConfirm(false); void run("lock"); }}>Lock vault</button>
          </footer>
        </section>
      </div>}
      {phase !== "ready" && <header className="vd-header">{brand}{session}</header>}
      {phase === "ready"
        ? <VaultBrowser brand={brand} session={session} files={files} folders={folders} trash={state.trash ?? []} profile={state.profile}
            busy={!!busy || picking} canUpload={!picking && (!busy || transferring)} transferring={transferring} status={status}
            failed={!busy && !state.ok} run={run} uploadFiles={uploadFiles} />
        : <TelegramSignIn phase={phase} busy={!!busy} status={status} run={run} />}
    </div>
  );
}
