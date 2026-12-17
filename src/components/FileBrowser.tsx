import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  ChevronRight,
  FolderOpen,
  FolderPlus,
  LayoutGrid,
  List,
  MoreHorizontal,
  RotateCcw,
  Star,
  Trash2,
  Upload,
  Users,
} from "lucide-react";
import {
  DriveItem,
  NavSection,
  SortDirection,
  SortKey,
  ViewMode,
} from "../types/drive";
import {
  formatBytes,
  formatDateLabel,
  getBreadcrumbs,
  getCategoryLabel,
  getFolderPathLabel,
  getFolderStats,
} from "../utils/format";
import { FileIcon } from "./FileIcon";
import { TiltSurface } from "./TiltSurface";

interface FileBrowserProps {
  section: Exclude<NavSection, "overview" | "settings">;
  allItems: DriveItem[];
  visibleItems: DriveItem[];
  currentFolderId: string | null;
  viewMode: ViewMode;
  sortKey: SortKey;
  sortDirection: SortDirection;
  selectedIds: string[];
  compactMode: boolean;
  searchQuery: string;
  onChangeViewMode: (mode: ViewMode) => void;
  onChangeSort: (key: SortKey) => void;
  onToggleSortDirection: () => void;
  onNavigateFolder: (folderId: string | null) => void;
  onSelectItem: (id: string, multi: boolean) => void;
  onSelectAll: (ids: string[]) => void;
  onClearSelection: () => void;
  onOpenItem: (item: DriveItem) => void;
  onToggleStar: (item: DriveItem) => void;
  onContextMenu: (item: DriveItem, x: number, y: number) => void;
  onNewFolder: () => void;
  onTriggerUpload: () => void;
  onBulkTrash: () => void;
  onBulkRestore: () => void;
  onBulkDeleteForever: () => void;
  onBulkStar: () => void;
  onClearSearch: () => void;
}

export function FileBrowser({
  section,
  allItems,
  visibleItems,
  currentFolderId,
  viewMode,
  sortKey,
  sortDirection,
  selectedIds,
  compactMode,
  searchQuery,
  onChangeViewMode,
  onChangeSort,
  onToggleSortDirection,
  onNavigateFolder,
  onSelectItem,
  onSelectAll,
  onClearSelection,
  onOpenItem,
  onToggleStar,
  onContextMenu,
  onNewFolder,
  onTriggerUpload,
  onBulkTrash,
  onBulkRestore,
  onBulkDeleteForever,
  onBulkStar,
  onClearSearch,
}: FileBrowserProps) {
  const selectedSet = new Set(selectedIds);
  const breadcrumbs =
    section === "my-drive" ? getBreadcrumbs(allItems, currentFolderId) : [];

  const folders = visibleItems.filter((i) => i.category === "folder");
  const files = visibleItems.filter((i) => i.category !== "folder");

  const getItemDisplaySize = (item: DriveItem) => {
    if (item.category === "folder") {
      return getFolderStats(allItems, item.id).totalBytes;
    }
    return item.sizeBytes;
  };

  const renderSortArrow = (key: SortKey) => {
    if (sortKey !== key) return null;
    return sortDirection === "asc" ? (
      <ArrowUp size={12} />
    ) : (
      <ArrowDown size={12} />
    );
  };

  const sectionEmptyCopy = () => {
    if (searchQuery.trim()) {
      return {
        title: "No matching items",
        subtitle: `Nothing matched "${searchQuery.trim()}" in this view.`,
        showClearSearch: true,
      };
    }
    switch (section) {
      case "trash":
        return {
          title: "Trash is empty",
          subtitle: "Files and folders you move to Trash will appear here.",
          showClearSearch: false,
        };
      case "starred":
        return {
          title: "No starred items",
          subtitle: "Star important files or folders to pin them here.",
          showClearSearch: false,
        };
      case "shared":
        return {
          title: "Nothing shared yet",
          subtitle:
            "Shared files and collaborative folders appear in this view.",
          showClearSearch: false,
        };
      case "recent":
        return {
          title: "No recent files",
          subtitle: "Add or open files to see recent activity here.",
          showClearSearch: false,
        };
      case "my-drive":
        return {
          title: "This folder is empty",
          subtitle: "Drop files here, click Add files, or create a new folder.",
          showClearSearch: false,
        };
    }
  };

  const allVisibleSelected =
    visibleItems.length > 0 &&
    visibleItems.every((item) => selectedSet.has(item.id));

  return (
    <div className={`browser-view ${compactMode ? "is-compact" : ""}`}>
      {/* Toolbar */}
      <div className="browser-toolbar">
        <div className="toolbar-left">
          {section === "my-drive" ? (
            <div className="breadcrumbs" aria-label="Folder path">
              {currentFolderId && (
                <button
                  type="button"
                  className="icon-btn back-btn"
                  onClick={() => {
                    const current = allItems.find(
                      (i) => i.id === currentFolderId,
                    );
                    onNavigateFolder(current?.parentId ?? null);
                  }}
                  aria-label="Go to parent folder"
                >
                  <ArrowLeft size={15} />
                </button>
              )}
              {breadcrumbs.map((crumb, idx) => {
                const isLast = idx === breadcrumbs.length - 1;
                return (
                  <div key={crumb.id ?? "root"} className="crumb-item">
                    {idx > 0 && (
                      <ChevronRight size={14} className="crumb-sep" />
                    )}
                    <button
                      type="button"
                      className={`crumb-btn ${isLast ? "is-current" : ""}`}
                      onClick={() => onNavigateFolder(crumb.id)}
                    >
                      {crumb.name}
                    </button>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="section-count-pill">
              <span>
                {visibleItems.length}{" "}
                {visibleItems.length === 1 ? "item" : "items"}
              </span>
            </div>
          )}
        </div>

        <div className="toolbar-right">
          {section === "my-drive" && (
            <button
              type="button"
              className="btn-secondary compact-btn"
              onClick={onNewFolder}
            >
              <FolderPlus size={14} />
              <span>New Folder</span>
            </button>
          )}

          <div className="sort-group">
            <select
              className="sort-select"
              value={sortKey}
              onChange={(e) => onChangeSort(e.target.value as SortKey)}
              aria-label="Sort files by"
            >
              <option value="name">Sort: Name</option>
              <option value="modifiedAt">Sort: Modified</option>
              <option value="size">Sort: Size</option>
              <option value="kind">Sort: Type</option>
            </select>
            <button
              type="button"
              className="icon-btn sort-dir-btn"
              onClick={onToggleSortDirection}
              aria-label={`Sort direction: ${sortDirection}`}
              title={
                sortDirection === "asc" ? "Ascending order" : "Descending order"
              }
            >
              {sortDirection === "asc" ? (
                <ArrowUp size={14} />
              ) : (
                <ArrowDown size={14} />
              )}
            </button>
          </div>

          <div className="view-toggle" role="group" aria-label="View mode">
            <button
              type="button"
              className={`view-toggle-btn ${
                viewMode === "grid" ? "is-active" : ""
              }`}
              onClick={() => onChangeViewMode("grid")}
              aria-label="Grid view"
              title="Grid view"
            >
              <LayoutGrid size={14} />
            </button>
            <button
              type="button"
              className={`view-toggle-btn ${
                viewMode === "list" ? "is-active" : ""
              }`}
              onClick={() => onChangeViewMode("list")}
              aria-label="List view"
              title="List view"
            >
              <List size={14} />
            </button>
          </div>
        </div>
      </div>

      {/* Selection Bar */}
      <AnimatePresence>
        {selectedIds.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: -8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.98 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            className="selection-bar"
          >
            <div className="selection-info">
              <button
                type="button"
                className={`select-check ${allVisibleSelected ? "is-checked" : ""}`}
                onClick={() =>
                  allVisibleSelected
                    ? onClearSelection()
                    : onSelectAll(visibleItems.map((i) => i.id))
                }
                aria-label="Toggle select all"
              >
                {allVisibleSelected && <Check size={12} />}
              </button>
              <span>
                <strong>{selectedIds.length}</strong> selected
              </span>
            </div>
            <div className="selection-actions">
              {section === "trash" ? (
                <>
                  <button
                    type="button"
                    className="btn-secondary compact-btn"
                    onClick={onBulkRestore}
                  >
                    <RotateCcw size={13} />
                    <span>Restore</span>
                  </button>
                  <button
                    type="button"
                    className="btn-danger compact-btn"
                    onClick={onBulkDeleteForever}
                  >
                    <Trash2 size={13} />
                    <span>Delete permanently</span>
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className="btn-secondary compact-btn"
                    onClick={onBulkStar}
                  >
                    <Star size={13} />
                    <span>Toggle Star</span>
                  </button>
                  <button
                    type="button"
                    className="btn-danger compact-btn"
                    onClick={onBulkTrash}
                  >
                    <Trash2 size={13} />
                    <span>Move to Trash</span>
                  </button>
                </>
              )}
              <button
                type="button"
                className="text-action-btn"
                onClick={onClearSelection}
              >
                Clear
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Empty State */}
      {visibleItems.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon-wrap">
            <FolderOpen size={26} />
          </div>
          <h3>{sectionEmptyCopy().title}</h3>
          <p>{sectionEmptyCopy().subtitle}</p>
          <div className="empty-actions">
            {sectionEmptyCopy().showClearSearch && (
              <button
                type="button"
                className="btn-secondary"
                onClick={onClearSearch}
              >
                Clear search
              </button>
            )}
            {section === "my-drive" && !searchQuery.trim() && (
              <>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={onNewFolder}
                >
                  <FolderPlus size={14} />
                  <span>New Folder</span>
                </button>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={onTriggerUpload}
                >
                  <Upload size={14} />
                  <span>Add files</span>
                </button>
              </>
            )}
          </div>
        </div>
      ) : viewMode === "grid" ? (
        <div className="grid-browser">
          {folders.length > 0 && (
            <div className="grid-group">
              <div className="grid-group-label">Folders ({folders.length})</div>
              <div className="items-grid">
                {folders.map((folder) => {
                  const isSelected = selectedSet.has(folder.id);
                  const stats = getFolderStats(allItems, folder.id);
                  return (
                    <div key={folder.id} className="folder-3d-shell">
                      <TiltSurface
                        className={`folder-card browser-card ${
                          isSelected ? "is-selected" : ""
                        }`}
                        onClick={(e) => {
                          if (e.metaKey || e.ctrlKey || e.shiftKey) {
                            onSelectItem(folder.id, true);
                          } else {
                            onSelectItem(folder.id, false);
                          }
                        }}
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.target === e.currentTarget && e.key === "Enter")
                            onOpenItem(folder);
                        }}
                        onDoubleClick={() => onOpenItem(folder)}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          onContextMenu(folder, e.clientX, e.clientY);
                        }}
                      >
                        <div className="folder-card-top">
                          <FileIcon category="folder" size="md" />
                          <div
                            className="card-actions-inline"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {!folder.trashed && (
                              <button
                                type="button"
                                className={`star-btn ${
                                  folder.starred ? "is-starred" : ""
                                }`}
                                onClick={() => onToggleStar(folder)}
                                aria-label={
                                  folder.starred
                                    ? "Unstar folder"
                                    : "Star folder"
                                }
                              >
                                <Star
                                  size={13}
                                  fill={
                                    folder.starred ? "currentColor" : "none"
                                  }
                                />
                              </button>
                            )}
                            <button
                              type="button"
                              className="card-more-btn"
                              aria-label={`Actions for ${folder.name}`}
                              onClick={(e) => {
                                const rect =
                                  e.currentTarget.getBoundingClientRect();
                                onContextMenu(
                                  folder,
                                  rect.right,
                                  rect.bottom + 6,
                                );
                              }}
                            >
                              <MoreHorizontal size={14} />
                            </button>
                          </div>
                        </div>

                        <div className="folder-card-name" title={folder.name}>
                          {folder.name}
                        </div>
                        <div className="folder-card-meta">
                          <span>
                            {stats.itemCount}{" "}
                            {stats.itemCount === 1 ? "item" : "items"}
                          </span>
                          <span>·</span>
                          <span>{formatBytes(stats.totalBytes)}</span>
                        </div>
                      </TiltSurface>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {files.length > 0 && (
            <div className="grid-group">
              <div className="grid-group-label">Files ({files.length})</div>
              <div className="items-grid">
                {files.map((file) => {
                  const isSelected = selectedSet.has(file.id);
                  return (
                    <TiltSurface
                      key={file.id}
                      className={`file-card browser-card ${
                        isSelected ? "is-selected" : ""
                      }`}
                      onClick={(e) => {
                        if (e.metaKey || e.ctrlKey || e.shiftKey) {
                          onSelectItem(file.id, true);
                        } else {
                          onSelectItem(file.id, false);
                        }
                      }}
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.target === e.currentTarget && e.key === "Enter")
                          onOpenItem(file);
                      }}
                      onDoubleClick={() => onOpenItem(file)}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        onContextMenu(file, e.clientX, e.clientY);
                      }}
                    >
                      <div className="file-card-top">
                        <FileIcon category={file.category} size="md" />
                        <div className="file-card-badges">
                          {file.extension && (
                            <span className="ext-badge">
                              {file.extension.toUpperCase()}
                            </span>
                          )}
                          <div
                            className="card-actions-inline"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {!file.trashed && (
                              <button
                                type="button"
                                className={`star-btn ${
                                  file.starred ? "is-starred" : ""
                                }`}
                                onClick={() => onToggleStar(file)}
                                aria-label={
                                  file.starred ? "Unstar file" : "Star file"
                                }
                              >
                                <Star
                                  size={13}
                                  fill={file.starred ? "currentColor" : "none"}
                                />
                              </button>
                            )}
                            <button
                              type="button"
                              className="card-more-btn"
                              aria-label={`Actions for ${file.name}`}
                              onClick={(e) => {
                                const rect =
                                  e.currentTarget.getBoundingClientRect();
                                onContextMenu(
                                  file,
                                  rect.right,
                                  rect.bottom + 6,
                                );
                              }}
                            >
                              <MoreHorizontal size={14} />
                            </button>
                          </div>
                        </div>
                      </div>

                      <div className="file-card-name" title={file.name}>
                        {file.name}
                      </div>

                      <div className="file-card-footer">
                        <span>{formatBytes(file.sizeBytes)}</span>
                        <span>{formatDateLabel(file.modifiedAt)}</span>
                      </div>
                    </TiltSurface>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="list-table-wrap">
          <div className="list-header-row">
            <div className="col-check">
              <button
                type="button"
                className={`select-check ${allVisibleSelected ? "is-checked" : ""}`}
                onClick={() =>
                  allVisibleSelected
                    ? onClearSelection()
                    : onSelectAll(visibleItems.map((i) => i.id))
                }
                aria-label="Select all items"
              >
                {allVisibleSelected && <Check size={12} />}
              </button>
            </div>
            <button
              type="button"
              className="col-name col-sort-btn"
              onClick={() => onChangeSort("name")}
            >
              <span>Name</span>
              {renderSortArrow("name")}
            </button>
            <button
              type="button"
              className="col-type col-sort-btn"
              onClick={() => onChangeSort("kind")}
            >
              <span>Type</span>
              {renderSortArrow("kind")}
            </button>
            <button
              type="button"
              className="col-size col-sort-btn"
              onClick={() => onChangeSort("size")}
            >
              <span>Size</span>
              {renderSortArrow("size")}
            </button>
            <button
              type="button"
              className="col-date col-sort-btn"
              onClick={() => onChangeSort("modifiedAt")}
            >
              <span>Modified</span>
              {renderSortArrow("modifiedAt")}
            </button>
            <div className="col-actions" />
          </div>

          <div className="list-body">
            {visibleItems.map((item) => {
              const isSelected = selectedSet.has(item.id);
              const sizeValue = getItemDisplaySize(item);
              return (
                <div
                  key={item.id}
                  className={`list-row ${isSelected ? "is-selected" : ""}`}
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey) {
                      onSelectItem(item.id, true);
                    } else {
                      onSelectItem(item.id, false);
                    }
                  }}
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.target === e.currentTarget && e.key === "Enter")
                      onOpenItem(item);
                  }}
                  onDoubleClick={() => onOpenItem(item)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    onContextMenu(item, e.clientX, e.clientY);
                  }}
                >
                  <div
                    className="col-check"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectItem(item.id, true);
                    }}
                  >
                    <button
                      type="button"
                      className={`select-check ${isSelected ? "is-checked" : ""}`}
                      aria-label={`Select ${item.name}`}
                    >
                      {isSelected && <Check size={12} />}
                    </button>
                  </div>

                  <div className="col-name">
                    <FileIcon category={item.category} size="sm" />
                    <div className="list-name-wrap">
                      <span className="list-item-name" title={item.name}>
                        {item.name}
                      </span>
                      {section !== "my-drive" && (
                        <span className="list-item-sub">
                          {getFolderPathLabel(allItems, item.parentId)}
                        </span>
                      )}
                    </div>
                    {item.shared && (
                      <span
                        className="shared-chip"
                        title={`Shared with ${item.sharedWith || "others"}`}
                      >
                        <Users size={11} />
                      </span>
                    )}
                  </div>

                  <div className="col-type">
                    <span className="type-pill">
                      {item.extension
                        ? item.extension.toUpperCase()
                        : getCategoryLabel(item.category)}
                    </span>
                  </div>

                  <div className="col-size">{formatBytes(sizeValue)}</div>

                  <div className="col-date">
                    {formatDateLabel(item.modifiedAt)}
                  </div>

                  <div
                    className="col-actions"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {!item.trashed && (
                      <button
                        type="button"
                        className={`star-btn ${item.starred ? "is-starred" : ""}`}
                        onClick={() => onToggleStar(item)}
                        aria-label={item.starred ? "Unstar" : "Star"}
                      >
                        <Star
                          size={14}
                          fill={item.starred ? "currentColor" : "none"}
                        />
                      </button>
                    )}
                    <button
                      type="button"
                      className="card-more-btn"
                      aria-label={`Actions for ${item.name}`}
                      onClick={(e) => {
                        const rect = e.currentTarget.getBoundingClientRect();
                        onContextMenu(item, rect.right, rect.bottom + 6);
                      }}
                    >
                      <MoreHorizontal size={15} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
