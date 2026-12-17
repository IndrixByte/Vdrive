import cloudLogo from "../assets/vcloud.webp?inline";
import {
  Clock,
  HardDrive,
  LayoutDashboard,
  Settings,
  Star,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { NavSection } from "../types/drive";
import { formatBytes } from "../utils/format";

interface SidebarProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  usedBytes: number;
  trashCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const PRIMARY_NAV: Array<{
  id: NavSection;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "my-drive", label: "My Drive", icon: HardDrive },
  { id: "recent", label: "Recent", icon: Clock },
  { id: "starred", label: "Starred", icon: Star },
  { id: "shared", label: "Shared", icon: Users },
  { id: "trash", label: "Trash", icon: Trash2 },
];

export function Sidebar({
  activeSection,
  onSelectSection,
  usedBytes,

  trashCount,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const handleNavClick = (section: NavSection) => {
    onSelectSection(section);
    onCloseMobile();
  };

  return (
    <>
      {mobileOpen && (
        <div
          className="sidebar-backdrop"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}
      <aside className={`sidebar ${mobileOpen ? "is-open" : ""}`}>
        <div className="sidebar-top">
          <div className="brand-row">
            <div className="brand-mark" aria-hidden="true">
              <img draggable={false} src={cloudLogo} alt="" width="38" />
            </div>
            <div className="brand-text">
              <span className="brand-name">Vdrive</span>
              <span className="brand-tag">Local preview</span>
            </div>
            <button
              type="button"
              className="icon-btn sidebar-close-btn"
              onClick={onCloseMobile}
              aria-label="Close navigation"
            >
              <X size={16} />
            </button>
          </div>

          <nav className="sidebar-nav" aria-label="Primary navigation">
            <div className="nav-group-label">Workspace</div>
            {PRIMARY_NAV.map((item) => {
              const Icon = item.icon;
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  aria-current={isActive ? "page" : undefined}
                  type="button"
                  className={`nav-item ${isActive ? "is-active" : ""}`}
                  onClick={() => handleNavClick(item.id)}
                >
                  <Icon size={16} strokeWidth={1.85} />
                  <span className="nav-item-label">{item.label}</span>
                  {item.id === "trash" && trashCount > 0 && (
                    <span className="nav-badge">{trashCount}</span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="sidebar-bottom">
          <div className="sidebar-storage-card">
            <div className="sidebar-storage-title">
              <HardDrive size={15} /> Preview files
            </div>
            <strong>{formatBytes(usedBytes)}</strong>
            <div className="sidebar-storage-meta">Cleared on reload</div>
          </div>
          <button
            type="button"
            className={`nav-item settings-nav-btn ${
              activeSection === "settings" ? "is-active" : ""
            }`}
            onClick={() => handleNavClick("settings")}
          >
            <Settings size={16} strokeWidth={1.85} />
            <span className="nav-item-label">Settings</span>
          </button>
        </div>
      </aside>
    </>
  );
}
