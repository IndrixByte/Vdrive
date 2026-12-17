import { ArrowRight, MoreHorizontal, Star } from "lucide-react";
import { DriveItem } from "../types/drive";
import {
  formatBytes,
  formatDateLabel,
  getFolderPathLabel,
  getFolderStats,
} from "../utils/format";
import { FileIcon } from "./FileIcon";
import { TiltSurface } from "./TiltSurface";
import { Vault3D, VaultSegment } from "./Vault3D";

interface DashboardOverviewProps {
  items: DriveItem[];
  searchQuery: string;
  onNavigateMyDrive: (folderId?: string | null) => void;
  onNewFolder: () => void;
  onOpenItem: (item: DriveItem) => void;
  onToggleStar: (item: DriveItem) => void;
  onContextMenu: (item: DriveItem, x: number, y: number) => void;
}

export function DashboardOverview({
  items,
  searchQuery,
  onNavigateMyDrive,
  onNewFolder,
  onOpenItem,
  onToggleStar,
  onContextMenu,
}: DashboardOverviewProps) {
  const activeItems = items.filter((item) => !item.trashed);
  const activeFiles = activeItems.filter((item) => item.category !== "folder");
  const activeFolders = activeItems.filter(
    (item) => item.category === "folder",
  );

  const usedBytes = activeFiles.reduce((acc, file) => acc + file.sizeBytes, 0);

  const sumCategory = (cats: DriveItem["category"][]) => {
    const matched = activeFiles.filter((f) => cats.includes(f.category));
    return {
      count: matched.length,
      bytes: matched.reduce((acc, f) => acc + f.sizeBytes, 0),
    };
  };

  const docStats = sumCategory(["document"]);
  const imageStats = sumCategory(["image"]);
  const mediaStats = sumCategory(["video", "audio"]);
  const otherStats = sumCategory(["archive", "code", "other"]);

  const vaultSegments: VaultSegment[] = [
    {
      id: "documents",
      label: "Documents",
      bytes: docStats.bytes,
      color: "#22D3EE",
    },
    {
      id: "images",
      label: "Images",
      bytes: imageStats.bytes,
      color: "#df9cff",
    },
    {
      id: "media",
      label: "Media",
      bytes: mediaStats.bytes,
      color: "#688BFF",
    },
    {
      id: "archives",
      label: "Other",
      bytes: otherStats.bytes,
      color: "#a57aff",
    },
  ];

  const query = searchQuery.trim().toLowerCase();

  const suggestedFolders = activeFolders
    .filter((folder) => query || folder.parentId === null || folder.isSuggested)
    .filter((folder) =>
      query ? folder.name.toLowerCase().includes(query) : true,
    )
    .slice(0, query ? undefined : 4);

  const recentFiles = [...activeFiles]
    .filter((file) => (query ? file.name.toLowerCase().includes(query) : true))
    .sort(
      (a, b) =>
        new Date(b.modifiedAt).getTime() - new Date(a.modifiedAt).getTime(),
    )
    .slice(0, query ? undefined : 6);

  return (
    <div className="dashboard-view">
      {/* Foreground Central 3D Storage Vault Hero */}
      <Vault3D
        usedBytes={usedBytes}
        totalFiles={activeFiles.length}
        totalFolders={activeFolders.length}
        segments={vaultSegments}
        onNavigateMyDrive={() => onNavigateMyDrive(null)}
        onNewFolder={onNewFolder}
      />

      <section className="dashboard-section">
        <div className="section-header">
          <div>
            <h3 className="section-title">
              {query ? "Matching folders" : "Quick access"}
            </h3>
          </div>
          <button
            type="button"
            className="text-link-btn"
            onClick={() => onNavigateMyDrive(null)}
          >
            <span>View all</span>
            <ArrowRight size={14} />
          </button>
        </div>

        {suggestedFolders.length === 0 ? (
          <div className="empty-inline">No matching folders found.</div>
        ) : (
          <div className="suggested-folders-grid">
            {suggestedFolders.map((folder) => {
              const stats = getFolderStats(items, folder.id);
              return (
                <div key={folder.id} className="folder-3d-shell">
                  <TiltSurface
                    className="folder-card interactive-card"
                    onClick={() => onNavigateMyDrive(folder.id)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      onContextMenu(folder, e.clientX, e.clientY);
                    }}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.target !== e.currentTarget) return;
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onNavigateMyDrive(folder.id);
                      }
                    }}
                  >
                    <div className="folder-card-top">
                      <FileIcon category="folder" size="md" />
                      <button
                        type="button"
                        className="card-more-btn"
                        aria-label={`Actions for ${folder.name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          const rect = e.currentTarget.getBoundingClientRect();
                          onContextMenu(folder, rect.right, rect.bottom + 6);
                        }}
                      >
                        <MoreHorizontal size={15} />
                      </button>
                    </div>
                    <div className="folder-card-name">{folder.name}</div>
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
        )}
      </section>

      {/* Recent files */}
      <section className="dashboard-section">
        <div className="section-header">
          <div>
            <h3 className="section-title">
              {query ? "Matching files" : "Recent files"}
            </h3>
          </div>
        </div>

        {recentFiles.length === 0 ? (
          <div className="empty-inline">No files match your search filter.</div>
        ) : (
          <div className="recent-table">
            {recentFiles.map((file) => (
              <div
                key={file.id}
                className="recent-row"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.target === e.currentTarget && e.key === "Enter")
                    onOpenItem(file);
                }}
                onClick={() => onOpenItem(file)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  onContextMenu(file, e.clientX, e.clientY);
                }}
              >
                <div className="recent-row-main">
                  <FileIcon category={file.category} size="sm" />
                  <div className="recent-row-text">
                    <span className="recent-row-name">{file.name}</span>
                    <span className="recent-row-path">
                      {getFolderPathLabel(items, file.parentId)}
                    </span>
                  </div>
                </div>

                <div className="recent-row-meta">
                  <span className="row-size">
                    {formatBytes(file.sizeBytes)}
                  </span>
                  <span className="row-date">
                    {formatDateLabel(file.modifiedAt)}
                  </span>
                </div>

                <div
                  className="recent-row-actions"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    className={`star-btn ${file.starred ? "is-starred" : ""}`}
                    aria-label={file.starred ? "Unstar file" : "Star file"}
                    onClick={() => onToggleStar(file)}
                  >
                    <Star
                      size={14}
                      fill={file.starred ? "currentColor" : "none"}
                    />
                  </button>
                  <button
                    type="button"
                    className="card-more-btn"
                    aria-label={`Actions for ${file.name}`}
                    onClick={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      onContextMenu(file, rect.right, rect.bottom + 6);
                    }}
                  >
                    <MoreHorizontal size={15} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
