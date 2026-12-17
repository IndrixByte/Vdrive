import { memo, useEffect, useRef } from "react";
import { SpatialIcon } from "./SpatialIcon";
import dock from "../assets/spatial/vault-dock.webp?inline";
import base from "../assets/spatial/vault-base.webp?inline";
import core from "../assets/spatial/vault-core.webp?inline";
import lid from "../assets/spatial/vault-lid.webp?inline";
import "../styles/vault-art.css";

// All four parts were rendered from the same orthographic camera. The shared
// center lets us separate the layers without a runtime mesh or render loop.
const layers = { dock, base, core, lid };

function Orbit() {
  return (
    <svg className="prism-platform" viewBox="0 0 1000 400" fill="none" preserveAspectRatio="none">
      <defs>
        <linearGradient id="prism-ray">
          <stop stopColor="#35bdff" stopOpacity="0" />
          <stop offset=".16" stopColor="#54c7ff" />
          <stop offset=".5" stopColor="#548aff" />
          <stop offset=".84" stopColor="#bb81ff" />
          <stop offset="1" stopColor="#c26aff" stopOpacity="0" />
        </linearGradient>
        <radialGradient id="prism-spot">
          <stop stopColor="#ffffff" /><stop offset=".23" stopColor="#80ceff" stopOpacity=".7" />
          <stop offset="1" stopColor="#5673ff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <g stroke="url(#prism-ray)">
        <ellipse cx="500" cy="220" rx="470" ry="89" transform="rotate(-9 500 220)" opacity=".5"/>
        <ellipse cx="500" cy="220" rx="435" ry="82" transform="rotate(-9 500 220)" strokeDasharray="2 8" opacity=".64"/>
        <ellipse cx="500" cy="220" rx="394" ry="114" transform="rotate(13 500 220)" opacity=".48"/>
        <ellipse cx="500" cy="220" rx="412" ry="126" transform="rotate(13 500 220)" opacity=".18"/>
        <ellipse cx="500" cy="292" rx="322" ry="98" opacity=".24"/>
        <ellipse cx="500" cy="292" rx="290" ry="91" opacity=".6" strokeDasharray="55 125 4 12 24 110"/>
        <ellipse cx="500" cy="292" rx="244" ry="89" opacity=".6"/>
      </g>
      {[[197,204],[247,125],[723,280],[780,142],[305,348],[692,75],[819,334],[332,69],[92,305],[909,201],[116,99],[614,365],[891,83]].map(([x,y],i) =>
        <g key={x}>
          <circle cx={x} cy={y} r={i%3===0 ? 11:6} fill="url(#prism-spot)" />
          <circle cx={x} cy={y} r={i%3===0 ? 2.6:1.4} fill={x<500?"#b4ffff":"#faceff"} />
        </g>)}
      <path fill="#b1faff" d="M268 46l2 9 8 2-8 2-2 9-2-9-8-2 8-2Z"/>
      <path fill="#ffe2ff" d="M762 211l2 8 7 2-7 2-2 8-2-8-7-2 7-2Z"/>
      <g fill="#aac6ff" opacity=".7">
        {[[153,227],[172,76],[367,28],[646,45],[900,244],[242,263],[857,158],[620,6],[76,211],[195,329],[423,17],[653,312],[701,363],[797,36],[957,124],[852,295],[96,148],[38,242],[299,161],[535,5],[728,184],[739,324],[203,42],[319,215],[399,382]].map(([x,y],i) =>
          <circle key={x} cx={x} cy={y} r={i%3 ? 1:1.6} />)}
      </g>
    </svg>
  );
}

export const VaultArtwork = memo(function VaultArtwork() {
  const stage = useRef<HTMLSpanElement>(null);
  const model = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const box = stage.current!;
    const stack = model.current!;
    const media = matchMedia("(prefers-reduced-motion: no-preference) and (hover: hover)");
    let frame = 0;
    let x = 0;
    let y = 0;
    function reset() {
      cancelAnimationFrame(frame);
      frame = 0;
      stack.style.removeProperty("transform");
      box.removeAttribute("data-tilting");
    }
    function move(e: PointerEvent) {
      if (!media.matches || e.pointerType === "touch") return;
      x = e.clientX;
      y = e.clientY;
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const bounds = box.getBoundingClientRect();
        if (!bounds.width || !bounds.height) return reset();
        const pitch = 18 * (.5 - (y - bounds.top) / bounds.height);
        const yaw = 24 * ((x - bounds.left) / bounds.width - .5);
        box.dataset.tilting = "";
        stack.style.transform = `rotateX(${pitch}deg) rotateY(${yaw}deg) rotateZ(${yaw * .24}deg)`;
      });
    }
    box.addEventListener("pointermove", move);
    box.addEventListener("pointerleave", reset);
    box.addEventListener("pointercancel", reset);
    window.addEventListener("blur", reset);
    media.addEventListener("change", reset);
    return () => {
      reset();
      box.removeEventListener("pointermove", move);
      box.removeEventListener("pointerleave", reset);
      box.removeEventListener("pointercancel", reset);
      window.removeEventListener("blur", reset);
      media.removeEventListener("change", reset);
    };
  }, []);

  return (
    <span className="prism-stage" aria-hidden="true" ref={stage}>
      <Orbit />
      <span className="prism-model" ref={model}>
        {Object.entries(layers).map(([name, src]) => (
          <img key={name} src={src} draggable={false} alt="" className={"prism-tray prism-" + name} />
        ))}
        <SpatialIcon size="orbit" category="folder" />
        <SpatialIcon size="orbit" category="image" />
        <SpatialIcon size="orbit" category="document" />
        <SpatialIcon size="orbit" category="video" />
      </span>
    </span>
  );
});
