import { Lock, Sliders } from "lucide-react";
import { ViewMode } from "../types/drive";

interface SettingsViewProps {
  defaultViewMode: ViewMode;
  compactMode: boolean;
  onChangeDefaultViewMode: (mode: ViewMode) => void;
  onToggleCompactMode: () => void;
}

export function SettingsView({
  defaultViewMode,
  compactMode,
  onChangeDefaultViewMode,
  onToggleCompactMode,
}: SettingsViewProps) {
  return (
    <div className="settings-view">
      <section className="settings-card">
        <div className="settings-card-header">
          <Sliders size={16} className="accent-cyan" />
          <div>
            <h3>Workspace Appearance</h3>
            <p>Customize how Vdrive displays files and lists</p>
          </div>
        </div>

        <div className="settings-rows">
          <div className="settings-row">
            <div>
              <div className="settings-label">Default File Layout</div>
              <div className="settings-desc">
                Choose between card grid or detailed list view when browsing
              </div>
            </div>
            <div className="segmented-control">
              <button
                type="button"
                className={defaultViewMode === "grid" ? "is-active" : ""}
                onClick={() => onChangeDefaultViewMode("grid")}
              >
                Grid
              </button>
              <button
                type="button"
                className={defaultViewMode === "list" ? "is-active" : ""}
                onClick={() => onChangeDefaultViewMode("list")}
              >
                List
              </button>
            </div>
          </div>

          <div className="settings-row">
            <div>
              <div className="settings-label">Compact Row Density</div>
              <div className="settings-desc">
                Tighten spacing in file tables to show more items at once
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={compactMode}
              className={`switch-btn ${compactMode ? "is-on" : ""}`}
              onClick={onToggleCompactMode}
            >
              <span className="switch-thumb" />
            </button>
          </div>

          <div className="settings-row">
            <div>
              <div className="settings-label">Theme</div>
              <div className="settings-desc">
                Obsidian dark mode calibrated for macOS &amp; desktop clarity
              </div>
            </div>
            <span className="status-pill">Obsidian Dark</span>
          </div>
        </div>
      </section>

      <section className="settings-card">
        <div className="settings-card-header">
          <Lock size={18} />
          <div>
            <h3>Preview mode</h3>
            <p>
              Open the desktop launcher to sign in to Telegram. The browser demo
              never requests credentials or transfers files.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
