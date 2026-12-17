import type { HTMLAttributes } from "react";

// Hover depth lives in CSS. The hit target never follows the pointer.
export function TiltSurface({
  className,
  children,
  ...events
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={`tilt-surface ${className ?? ""}`} {...events}>
      {children}
    </div>
  );
}
