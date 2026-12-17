import { memo } from "react";
import type { FileCategory } from "../types/drive";
import folder from "../assets/spatial/folder.webp?inline";
import document from "../assets/spatial/document.webp?inline";
import image from "../assets/spatial/image.webp?inline";
import video from "../assets/spatial/media.webp?inline";
import audio from "../assets/spatial/audio.webp?inline";
import archive from "../assets/spatial/archive.webp?inline";
import shield from "../assets/spatial/shield.webp?inline";
import trash from "../assets/spatial/trash.webp?inline";
import plane from "../assets/spatial/plane.webp?inline";

const textures = { folder, document, image, video, audio, archive, shield, plane, trash, code: document, other: archive };
type Props = {
  category: FileCategory | "shield" | "plane" | "trash";
  size?: "sm" | "md" | "lg" | "orbit";
};

export const SpatialIcon = memo(function SpatialIcon({ category, size = "sm" }: Props) {
  return <img className={"sculpt sculpt-" + size + " sculpt-" + category} draggable={false}
    src={textures[category]} alt="" />;
});
