import {
  ChangeEvent,
  DragEvent,
  useCallback,
  useEffect,
  useMemo,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { AnimatePresence, motion } from "framer-motion";
import { UploadCloud, X } from "lucide-react";
import { ContextMenu } from "./components/ContextMenu";
import { DashboardOverview } from "./components/DashboardOverview";
import { FileBrowser } from "./components/FileBrowser";
import { Header } from "./components/Header";
import {
  FileDetailModal,
  NewFolderModal,
  RenameModal,
} from "./components/Modals";
import { SettingsView } from "./components/SettingsView";
import { Sidebar } from "./components/Sidebar";
import { INITIAL_DRIVE_ITEMS, INITIAL_NOTIFICATIONS } from "./data/mockDrive";
import {
  ContextMenuState,
  DriveItem,
  NavSection,
  NotificationItem,
  SortDirection,
  SortKey,
  ToastNotice,
  ViewMode,
} from "./types/drive";
import {
  getFolderPathLabel,
  getFolderStats,
  inferFileCategory,
} from "./utils/format";
import "./styles/tokens.css";
import "./App.css";
import "./styles/workspace.css";
import "./styles/glass.css";

function basenameFromPath(filePath: string): string {
  const parts = filePath.split(/[/\\]/);
  return parts[parts.length - 1] || filePath;
}

export function App() {
  const [items, setItems] = useState<DriveItem[]>(INITIAL_DRIVE_ITEMS);
  const [activeSection, setActiveSection] = useState<NavSection>("overview");
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>("grid");
  const [sortKey, setSortKey] = useState<SortKey>("name");
  const [sortDirection, setSortDirection] = useState<SortDirection>("asc");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [notifications, setNotifications] = useState<NotificationItem[]>(
    INITIAL_NOTIFICATIONS,
  );
  const [compactMode, setCompactMode] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [renameTarget, setRenameTarget] = useState<DriveItem | null>(null);
  const [detailTarget, setDetailTarget] = useState<DriveItem | null>(null);
  const [toasts, setToasts] = useState<ToastNotice[]>([]);
  const [isDragging, setIsDragging] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const dragCounterRef = useRef(0);
  useEffect(() => {
    const wide = window.matchMedia("(min-width: 901px)");
    const closeMenu = () => setMobileMenuOpen(false);
    const clearTransientState = () => {
      setContextMenu(null);
      dragCounterRef.current = 0;
      setIsDragging(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeMenu();
    };
    wide.addEventListener("change", closeMenu);
    window.addEventListener("blur", clearTransientState);
    window.addEventListener("keydown", onKey);
    return () => {
      wide.removeEventListener("change", closeMenu);
      window.removeEventListener("blur", clearTransientState);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  const pushToast = useCallback(
    (
      title: string,
      description?: string,
      tone: ToastNotice["tone"] = "cyan",
    ) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [
        ...prev.slice(-2),
        { id, title, description, tone },
      ]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4200);
    },
    [],
  );

  const addLocalFiles = useCallback(
    (incoming: Array<{ name: string; sizeBytes: number }>) => {
      if (incoming.length === 0) return;

      const targetParentId =
        activeSection === "my-drive" ? currentFolderId : null;
      const nowIso = new Date().toISOString();

      const newItems: DriveItem[] = incoming.map((file, idx) => {
        const { category, extension } = inferFileCategory(file.name);
        return {
          id: `local-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
          parentId: targetParentId,
          name: file.name,
          category,
          extension,
          sizeBytes: file.sizeBytes,
          modifiedAt: nowIso,
          starred: false,
          shared: false,
          trashed: false,
          owner: "You",
          previewNote:
            "Added during this session via local file picker or drag-and-drop. Stored in memory only (no cloud upload yet).",
        };
      });

      setItems((prev) => [...newItems, ...prev]);

      if (activeSection === "trash" || activeSection === "settings") {
        setActiveSection("my-drive");
      }

      const targetLabel = targetParentId
        ? getFolderPathLabel(items, targetParentId)
        : "My Drive";

      pushToast(
        `Added ${newItems.length} ${newItems.length === 1 ? "file" : "files"} to ${targetLabel}`,
        "File details only. Nothing was uploaded or backed up.",
        "cyan",
      );
    },
    [activeSection, currentFolderId, items, pushToast],
  );

  // Subscribe once per WebView, with the current destination after each commit.
  const addDroppedFiles = useRef(addLocalFiles);
  useLayoutEffect(() => {
    addDroppedFiles.current = addLocalFiles;
  }, [addLocalFiles]);

  useEffect(() => {
    if (typeof window === "undefined" || !("__TAURI_INTERNALS__" in window)) {
      return;
    }

    let unlisten: (() => void) | undefined;
    let cancelled = false;

    import("@tauri-apps/api/webview")
      .then(({ getCurrentWebview }) =>
        getCurrentWebview().onDragDropEvent((event) => {
          if (cancelled) return;
          if (event.payload.type === "enter" || event.payload.type === "over") {
            setIsDragging(true);
          } else if (event.payload.type === "leave") {
            setIsDragging(false);
          } else if (event.payload.type === "drop") {
            setIsDragging(false);
            const dropped = event.payload.paths.map((p) => ({
              name: basenameFromPath(p),
              sizeBytes: 0,
            }));
            addDroppedFiles.current(dropped);
          }
        }),
      )
      .then((fn) => {
        if (cancelled) {
          fn();
        } else {
          unlisten = fn;
        }
      })
      .catch(() => {
        // Ignore when webview listener isn't available
      });

    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, []);

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    const picked = Array.from(fileList).map((file) => ({
      name: file.name,
      sizeBytes: file.size,
    }));
    addLocalFiles(picked);
    e.target.value = "";
  };

  const handleDragEnter = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragCounterRef.current += 1;
    if (e.dataTransfer?.types?.includes("Files")) {
      setIsDragging(true);
    }
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
    if (dragCounterRef.current === 0) {
      setIsDragging(false);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragCounterRef.current = 0;
    setIsDragging(false);
    const files = e.dataTransfer?.files;
    if (!files || files.length === 0) return;
    addLocalFiles(
      Array.from(files).map((file) => ({
        name: file.name,
        sizeBytes: file.size,
      })),
    );
  };

  const activeFiles = useMemo(
    () => items.filter((item) => !item.trashed && item.category !== "folder"),
    [items],
  );
  const usedBytes = useMemo(
    () => activeFiles.reduce((sum, item) => sum + item.sizeBytes, 0),
    [activeFiles],
  );
  const trashCount = useMemo(
    () => items.filter((item) => item.trashed).length,
    [items],
  );

  const handleSectionSelect = (section: NavSection) => {
    setActiveSection(section);
    setSearchQuery("");
    setSelectedIds([]);
    if (section !== "my-drive") {
      setCurrentFolderId(null);
    }
  };

  const handleNavigateMyDrive = (folderId: string | null = null) => {
    setActiveSection("my-drive");
    setSearchQuery("");
    setCurrentFolderId(folderId);
    setSelectedIds([]);
  };

  const handleSortChange = (key: SortKey) => {
    if (sortKey === key) {
      setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDirection(key === "modifiedAt" || key === "size" ? "desc" : "asc");
    }
  };

  const visibleBrowserItems = useMemo(() => {
    if (activeSection === "overview" || activeSection === "settings") {
      return [];
    }

    const query = searchQuery.trim().toLowerCase();
    let filtered = items.filter((item) => {
      if (activeSection === "trash") {
        return item.trashed;
      }
      if (item.trashed) return false;

      if (activeSection === "my-drive") {
        return query ? true : item.parentId === currentFolderId;
      }
      if (activeSection === "recent") {
        return item.category !== "folder";
      }
      if (activeSection === "starred") {
        return item.starred;
      }
      if (activeSection === "shared") {
        return item.shared;
      }
      return false;
    });

    if (query) {
      filtered = filtered.filter((item) =>
        item.name.toLowerCase().includes(query),
      );
    }

    const sorted = [...filtered].sort((a, b) => {
      if (sortKey === "name" || sortKey === "kind") {
        if (a.category === "folder" && b.category !== "folder") return -1;
        if (a.category !== "folder" && b.category === "folder") return 1;
      }

      let cmp = 0;
      switch (sortKey) {
        case "name":
          cmp = a.name.localeCompare(b.name, undefined, {
            sensitivity: "base",
          });
          break;
        case "modifiedAt":
          cmp =
            new Date(a.modifiedAt).getTime() - new Date(b.modifiedAt).getTime();
          break;
        case "size": {
          const sizeA =
            a.category === "folder"
              ? getFolderStats(items, a.id).totalBytes
              : a.sizeBytes;
          const sizeB =
            b.category === "folder"
              ? getFolderStats(items, b.id).totalBytes
              : b.sizeBytes;
          cmp = sizeA - sizeB;
          break;
        }
        case "kind":
          cmp = (a.extension ?? a.category).localeCompare(
            b.extension ?? b.category,
          );
          break;
      }

      return sortDirection === "asc" ? cmp : -cmp;
    });

    return sorted;
  }, [
    activeSection,
    currentFolderId,
    items,
    searchQuery,
    sortDirection,
    sortKey,
  ]);

  const handleOpenItem = (item: DriveItem) => {
    if (item.trashed) {
      setDetailTarget(item);
      return;
    }
    if (item.category === "folder") {
      setActiveSection("my-drive");
      setCurrentFolderId(item.id);
      setSelectedIds([]);
      setSearchQuery("");
    } else {
      setDetailTarget(item);
    }
  };

  const handleSelectItem = (id: string, multi: boolean) => {
    setSelectedIds((prev) => {
      if (!multi) {
        return prev.length === 1 && prev[0] === id ? [] : [id];
      }
      return prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
    });
  };

  const handleToggleStar = (target: DriveItem) => {
    setItems((prev) =>
      prev.map((item) =>
        item.id === target.id ? { ...item, starred: !item.starred } : item,
      ),
    );
    setDetailTarget((prev) =>
      prev && prev.id === target.id
        ? { ...prev, starred: !prev.starred }
        : prev,
    );
  };

  const handleCreateFolder = (name: string) => {
    const parentId = activeSection === "my-drive" ? currentFolderId : null;
    const newFolder: DriveItem = {
      id: `fld-${Date.now()}`,
      parentId,
      name,
      category: "folder",
      sizeBytes: 0,
      modifiedAt: new Date().toISOString(),
      starred: false,
      shared: false,
      trashed: false,
      owner: "You",
    };
    setItems((prev) => [newFolder, ...prev]);
    setSearchQuery("");
    setSelectedIds([]);
    if (activeSection !== "my-drive") {
      setActiveSection("my-drive");
      setCurrentFolderId(null);
    }
    pushToast(
      `Created folder "${name}"`,
      "Available until you close or reload Vdrive.",
      "purple",
    );
  };

  const handleRenameConfirm = (id: string, nextName: string) => {
    setItems((prev) =>
      prev.map((item) =>
        item.id === id
          ? {
              ...item,
              name: nextName,
              modifiedAt: new Date().toISOString(),
            }
          : item,
      ),
    );
    pushToast("Item renamed", `Renamed to "${nextName}"`, "neutral");
  };

  const handleMoveToTrash = (ids: string[]) => {
    const idSet = new Set(ids);
    setItems((prev) =>
      prev.map((item) =>
        idSet.has(item.id) ? { ...item, trashed: true } : item,
      ),
    );
    setSelectedIds([]);
    pushToast(
      `Moved ${ids.length} ${ids.length === 1 ? "item" : "items"} to Trash`,
      "You can restore them anytime from Trash.",
      "neutral",
    );
  };

  const handleRestore = (ids: string[]) => {
    const idSet = new Set(ids);
    setItems((prev) =>
      prev.map((item) =>
        idSet.has(item.id) ? { ...item, trashed: false } : item,
      ),
    );
    setSelectedIds([]);
    pushToast(
      `Restored ${ids.length} ${ids.length === 1 ? "item" : "items"}`,
      undefined,
      "cyan",
    );
  };

  const handleDeleteForever = (ids: string[]) => {
    const toRemove = new Set(ids);
    let added = true;
    while (added) {
      added = false;
      for (const item of items) {
        if (
          item.parentId &&
          toRemove.has(item.parentId) &&
          !toRemove.has(item.id)
        ) {
          toRemove.add(item.id);
          added = true;
        }
      }
    }

    setItems((prev) => prev.filter((item) => !toRemove.has(item.id)));
    setSelectedIds([]);
    pushToast(
      `Permanently deleted ${ids.length} ${ids.length === 1 ? "item" : "items"}`,
      undefined,
      "neutral",
    );
  };

  const handleBulkStar = () => {
    const idSet = new Set(selectedIds);
    const anyUnstarred = items.some((i) => idSet.has(i.id) && !i.starred);
    setItems((prev) =>
      prev.map((item) =>
        idSet.has(item.id) ? { ...item, starred: anyUnstarred } : item,
      ),
    );
  };

  const { pageTitle, pageSubtitle } = useMemo(() => {
    switch (activeSection) {
      case "overview":
        return { pageTitle: "Overview", pageSubtitle: "Workspace summary" };
      case "my-drive": {
        if (currentFolderId) {
          const folder = items.find((i) => i.id === currentFolderId);
          return {
            pageTitle: folder?.name ?? "My Drive",
            pageSubtitle: getFolderPathLabel(items, folder?.parentId ?? null),
          };
        }
        return {
          pageTitle: "My Drive",
          pageSubtitle: "All local preview folders & files",
        };
      }
      case "recent":
        return { pageTitle: "Recent", pageSubtitle: "Recently modified files" };
      case "starred":
        return {
          pageTitle: "Starred",
          pageSubtitle: "Pinned files and folders",
        };
      case "shared":
        return { pageTitle: "Shared", pageSubtitle: "Shared items preview" };
      case "trash":
        return { pageTitle: "Trash", pageSubtitle: "Deleted items" };
      case "settings":
        return {
          pageTitle: "Settings",
          pageSubtitle: "Appearance & planned integrations",
        };
    }
  }, [activeSection, currentFolderId, items]);

  const viewKey =
    activeSection === "my-drive"
      ? `my-drive-${currentFolderId ?? "root"}`
      : activeSection;

  return (
    <div
      className="app-shell"
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="sr-only-input"
        onChange={handleFileInputChange}
      />

      <Sidebar
        activeSection={activeSection}
        onSelectSection={handleSectionSelect}
        usedBytes={usedBytes}
        trashCount={trashCount}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="main-column">
        <Header
          pageTitle={pageTitle}
          pageSubtitle={pageSubtitle}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          notifications={notifications}
          onMarkAllRead={() =>
            setNotifications((prev) => prev.map((n) => ({ ...n, read: true })))
          }
          onTriggerUpload={() => fileInputRef.current?.click()}
          onOpenSettings={() => handleSectionSelect("settings")}
          onToggleMobileMenu={() => setMobileMenuOpen((prev) => !prev)}
          activeSection={activeSection}
        />

        <main key={viewKey} className="main-content">
          <div className="page-view">
            {activeSection === "overview" && (
              <DashboardOverview
                items={items}
                searchQuery={searchQuery}
                onNavigateMyDrive={handleNavigateMyDrive}
                onNewFolder={() => setNewFolderOpen(true)}
                onOpenItem={handleOpenItem}
                onToggleStar={handleToggleStar}
                onContextMenu={(item, x, y) => setContextMenu({ item, x, y })}
              />
            )}

            {activeSection !== "overview" && activeSection !== "settings" && (
              <FileBrowser
                section={activeSection}
                allItems={items}
                visibleItems={visibleBrowserItems}
                currentFolderId={currentFolderId}
                viewMode={viewMode}
                sortKey={sortKey}
                sortDirection={sortDirection}
                selectedIds={selectedIds}
                compactMode={compactMode}
                searchQuery={searchQuery}
                onChangeViewMode={setViewMode}
                onChangeSort={handleSortChange}
                onToggleSortDirection={() =>
                  setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"))
                }
                onNavigateFolder={(folderId) => {
                  setSearchQuery("");
                  setCurrentFolderId(folderId);
                  setSelectedIds([]);
                }}
                onSelectItem={handleSelectItem}
                onSelectAll={(ids) => setSelectedIds(ids)}
                onClearSelection={() => setSelectedIds([])}
                onOpenItem={handleOpenItem}
                onToggleStar={handleToggleStar}
                onContextMenu={(item, x, y) => setContextMenu({ item, x, y })}
                onNewFolder={() => setNewFolderOpen(true)}
                onTriggerUpload={() => fileInputRef.current?.click()}
                onBulkTrash={() => handleMoveToTrash(selectedIds)}
                onBulkRestore={() => handleRestore(selectedIds)}
                onBulkDeleteForever={() => handleDeleteForever(selectedIds)}
                onBulkStar={handleBulkStar}
                onClearSearch={() => setSearchQuery("")}
              />
            )}

            {activeSection === "settings" && (
              <SettingsView
                defaultViewMode={viewMode}
                compactMode={compactMode}
                onChangeDefaultViewMode={setViewMode}
                onToggleCompactMode={() => setCompactMode((prev) => !prev)}
              />
            )}
          </div>
        </main>
      </div>

      {/* Drag-and-drop overlay */}
      <AnimatePresence>
        {isDragging && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="drop-overlay"
            aria-live="polite"
          >
            <motion.div
              initial={{ scale: 0.94 }}
              animate={{ scale: 1 }}
              exit={{ scale: 0.95 }}
              className="drop-overlay-card"
            >
              <div className="drop-icon-circle">
                <UploadCloud size={28} className="accent-cyan" />
              </div>
              <h3>Drop files to add to Vdrive</h3>
              <p>
                Files will appear in{" "}
                <strong>
                  {activeSection === "my-drive" && currentFolderId
                    ? getFolderPathLabel(items, currentFolderId)
                    : "My Drive"}
                </strong>{" "}
                (local UI preview)
              </p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Context Menu */}
      <ContextMenu
        menu={contextMenu}
        onClose={() => setContextMenu(null)}
        onOpen={handleOpenItem}
        onToggleStar={handleToggleStar}
        onRename={(item) => setRenameTarget(item)}
        onDetails={(item) => setDetailTarget(item)}
        onMoveToTrash={(item) => handleMoveToTrash([item.id])}
        onRestore={(item) => handleRestore([item.id])}
        onDeleteForever={(item) => handleDeleteForever([item.id])}
      />

      {/* Modals */}
      <NewFolderModal
        open={newFolderOpen}
        onClose={() => setNewFolderOpen(false)}
        onCreate={handleCreateFolder}
      />

      <RenameModal
        item={renameTarget}
        onClose={() => setRenameTarget(null)}
        onConfirm={handleRenameConfirm}
      />

      <FileDetailModal
        item={detailTarget}
        allItems={items}
        onClose={() => setDetailTarget(null)}
        onToggleStar={handleToggleStar}
      />

      {/* Toast Stack */}
      <div className="toast-stack" aria-live="polite">
        <AnimatePresence>
          {toasts.map((toast) => (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: 14, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.96 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              className={`toast-card tone-${toast.tone}`}
            >
              <div className="toast-body">
                <div className="toast-title">{toast.title}</div>
                {toast.description && (
                  <div className="toast-desc">{toast.description}</div>
                )}
              </div>
              <button
                type="button"
                className="icon-btn toast-close"
                onClick={() =>
                  setToasts((prev) => prev.filter((t) => t.id !== toast.id))
                }
                aria-label="Dismiss notification"
              >
                <X size={13} />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}

export default App;
