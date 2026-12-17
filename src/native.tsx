import "./styles/tokens.css";
import { createRoot } from "react-dom/client";
import CloudApp from "./Cloud";

// The native bridge always opens the vault. Keep the sample workspace, Tauri,
// and its animation runtime entirely outside the desktop application's JS.
createRoot(document.getElementById("root")!).render(<CloudApp />);
