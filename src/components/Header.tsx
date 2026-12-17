import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Bell,
  CheckCheck,
  Lock,
  Menu,
  Search,
  Send,
  Settings,
  Upload,
  X,
} from "lucide-react";
import { NavSection, NotificationItem } from "../types/drive";

interface HeaderProps {
  pageTitle: string;
  pageSubtitle?: string;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  notifications: NotificationItem[];
  onMarkAllRead: () => void;
  onTriggerUpload: () => void;
  onOpenSettings: () => void;
  onToggleMobileMenu: () => void;
  activeSection: NavSection;
}

export function Header({
  pageTitle,
  pageSubtitle,
  searchQuery,
  onSearchChange,
  notifications,
  onMarkAllRead,
  onTriggerUpload,
  onOpenSettings,
  onToggleMobileMenu,
}: HeaderProps) {
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const notifContainerRef = useRef<HTMLDivElement>(null);
  const profileContainerRef = useRef<HTMLDivElement>(null);

  const unreadCount = notifications.filter((n) => !n.read).length;

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        searchRef.current?.focus();
      }
      if (event.key === "Escape") {
        setNotifOpen(false);
        setProfileOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        notifContainerRef.current &&
        !notifContainerRef.current.contains(target)
      ) {
        setNotifOpen(false);
      }
      if (
        profileContainerRef.current &&
        !profileContainerRef.current.contains(target)
      ) {
        setProfileOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  return (
    <header className="top-header">
      <div className="header-left">
        <button
          type="button"
          className="icon-btn mobile-menu-btn"
          onClick={onToggleMobileMenu}
          aria-label="Open navigation"
        >
          <Menu size={18} />
        </button>
        <div className="header-title-wrap">
          <h1 className="header-title">{pageTitle}</h1>
          {pageSubtitle && (
            <span className="header-subtitle">{pageSubtitle}</span>
          )}
        </div>
      </div>

      <div className="header-center">
        <div className="search-box">
          <Search size={15} className="search-icon" />
          <input
            ref={searchRef}
            type="text"
            className="search-input"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search files and folders..."
            aria-label="Search files and folders"
          />
          {searchQuery ? (
            <button
              type="button"
              className="search-clear-btn"
              onClick={() => onSearchChange("")}
              aria-label="Clear search"
            >
              <X size={13} />
            </button>
          ) : (
            <kbd className="shortcut-kbd">⌘K</kbd>
          )}
        </div>
      </div>

      <div className="header-right">
        <motion.button
          type="button"
          whileTap={{ scale: 0.96 }}
          className="btn-primary upload-btn"
          aria-label="Add files to local preview"
          title="Session only. No cloud upload."
          onClick={onTriggerUpload}
        >
          <Upload size={15} />
          <span>Add files</span>
        </motion.button>

        <div className="popover-anchor" ref={notifContainerRef}>
          <button
            type="button"
            className={`icon-btn ${notifOpen ? "is-active" : ""}`}
            onClick={() => {
              setNotifOpen((prev) => !prev);
              setProfileOpen(false);
            }}
            aria-label="Notifications"
          >
            <Bell size={16} />
            {unreadCount > 0 && <span className="notif-dot" />}
          </button>

          <AnimatePresence>
            {notifOpen && (
              <motion.div
                initial={{ opacity: 0, y: -8, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.97 }}
                transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                className="popover-panel notif-panel"
                role="dialog"
                aria-label="Notifications"
              >
                <div className="popover-header">
                  <span>Notifications</span>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      className="text-action-btn"
                      onClick={onMarkAllRead}
                    >
                      <CheckCheck size={13} />
                      Mark read
                    </button>
                  )}
                </div>
                <div className="notif-list">
                  {notifications.map((item) => (
                    <div
                      key={item.id}
                      className={`notif-item ${item.read ? "is-read" : ""}`}
                    >
                      <span className={`notif-tone tone-${item.tone}`} />
                      <div className="notif-body">
                        <div className="notif-title-row">
                          <span className="notif-title">{item.title}</span>
                          <span className="notif-time">{item.time}</span>
                        </div>
                        <p className="notif-detail">{item.detail}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <div className="popover-anchor" ref={profileContainerRef}>
          <button
            type="button"
            className={`profile-trigger ${profileOpen ? "is-active" : ""}`}
            onClick={() => {
              setProfileOpen((prev) => !prev);
              setNotifOpen(false);
            }}
            aria-label="User profile"
          >
            <span className="profile-avatar">VD</span>
          </button>

          <AnimatePresence>
            {profileOpen && (
              <motion.div
                initial={{ opacity: 0, y: -8, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.97 }}
                transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                className="popover-panel profile-panel"
                role="dialog"
                aria-label="Account overview"
              >
                <div className="profile-card-top">
                  <span className="profile-avatar large">VD</span>
                  <div>
                    <div className="profile-name">Local Workspace</div>
                    <div className="profile-sub">Session preview</div>
                  </div>
                </div>
                <div className="profile-status-list">
                  <div className="profile-status-row">
                    <Send size={14} className="accent-cyan" />
                    <span>Telegram Sync</span>
                    <span className="status-pill">Not connected</span>
                  </div>
                  <div className="profile-status-row">
                    <Lock size={14} className="accent-purple" />
                    <span>Local Encryption</span>
                    <span className="status-pill">Desktop only</span>
                  </div>
                </div>
                <button
                  type="button"
                  className="popover-footer-btn"
                  onClick={() => {
                    setProfileOpen(false);
                    onOpenSettings();
                  }}
                >
                  <Settings size={14} />
                  Open Settings
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </header>
  );
}
