import "../styles/file-icons.css";
import {
  File,
  FileArchive,
  FileCode2,
  FileText,
  Film,
  Image,
  Music,
} from "lucide-react";
import { FileCategory } from "../types/drive";

interface FileIconProps {
  category: FileCategory;
  size?: "sm" | "md" | "lg";
}

export function FileIcon({ category, size = "md" }: FileIconProps) {
  const iconSize = size === "sm" ? 16 : size === "lg" ? 22 : 18;

  const renderGlyph = () => {
    switch (category) {
      case "folder":
        return (
          <span className="folder-art" aria-hidden="true">
            <i />
          </span>
        );
      case "document":
        return <FileText size={iconSize} strokeWidth={1.75} />;
      case "image":
        return <Image size={iconSize} strokeWidth={1.75} />;
      case "video":
        return <Film size={iconSize} strokeWidth={1.75} />;
      case "audio":
        return <Music size={iconSize} strokeWidth={1.75} />;
      case "archive":
        return <FileArchive size={iconSize} strokeWidth={1.75} />;
      case "code":
        return <FileCode2 size={iconSize} strokeWidth={1.75} />;
      case "other":
        return <File size={iconSize} strokeWidth={1.75} />;
    }
  };

  return (
    <span
      className={`file-icon-badge file-icon-${category} file-icon-sz-${size}`}
    >
      {renderGlyph()}
    </span>
  );
}
