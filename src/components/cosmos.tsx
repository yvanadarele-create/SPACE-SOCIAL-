"use client";
import { useEffect, useRef } from "react";

/** Repeatable random numbers, so the sky does not jump between visits. */
function random(seed: number) { return () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; }
const LAYERS = [{ per: 5200, size: 0.75, light: 0.5, depth: 6 }, { per: 14000, size: 1.05, light: 0.75, depth: 16 }, { per: 60000, size: 1.5, light: 0.95, depth: 34 }];
const GLINTS = [[7, 18], [16, 64], [28, 9], [37, 81], [52, 28], [63, 70], [74, 14], [83, 46], [93, 77], [46, 52]];

/**
 * The sky behind the whole product. The stars are drawn once per size; afterwards only the layers move,
 * so nothing is redrawn while someone reads, types or scrolls.
 */
export function Cosmos() {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = root.current!, light = el.querySelector<HTMLElement>(".cosmos-light")!, sheets = [...el.querySelectorAll("canvas")];
    const calm = matchMedia("(prefers-reduced-motion: reduce)"), off = new AbortController(), on = { signal: off.signal, passive: true };
    const paint = () => sheets.forEach((c, i) => {
      const { per, size, light: l } = LAYERS[i], ratio = Math.min(devicePixelRatio || 1, 2), w = c.clientWidth, h = c.clientHeight, r = random(91 + i * 37), g = c.getContext("2d");
      if (!g || !w) return;
      c.width = w * ratio; c.height = h * ratio; g.scale(ratio, ratio);
      for (let n = (w * h) / per; n > 0; n--) {
        const s = size * (0.45 + 0.75 * r() ** 2), tint = r();
        g.globalAlpha = l * (0.2 + 0.8 * r() ** 2); g.fillStyle = tint < 0.86 ? "#fff" : tint < 0.96 ? "#dccbff" : "#bcd6ff";
        g.beginPath(); g.arc(r() * w, r() * h, s, 0, 7); g.fill();
      }
    });
    let width = 0, raf = 0;
    const aim = { x: innerWidth * 0.7, y: innerHeight * 0.2 }, at = { ...aim };
    const move = () => {
      raf = 0;
      at.x += (aim.x - at.x) * 0.09; at.y += (aim.y - at.y) * 0.09;
      light.style.transform = `translate3d(${at.x}px,${at.y}px,0)`;
      const x = at.x / innerWidth - 0.5, y = at.y / innerHeight - 0.5, down = Math.min(1, scrollY / 2600);
      sheets.forEach((c, i) => { const d = LAYERS[i].depth; c.style.transform = `translate3d(${-x * d}px,${-y * d - down * d * 1.4}px,0)`; });
      if (Math.abs(aim.x - at.x) + Math.abs(aim.y - at.y) > 0.5) wake();
    };
    const wake = () => { if (!raf && !calm.matches) raf = requestAnimationFrame(move); };
    const resize = () => { if (innerWidth !== width) { width = innerWidth; paint(); } };
    resize(); light.style.transform = `translate3d(${at.x}px,${at.y}px,0)`;
    addEventListener("resize", resize, on);
    addEventListener("scroll", wake, on);
    addEventListener("pointermove", (e) => {
      if (e.pointerType !== "mouse") return;
      aim.x = e.clientX; aim.y = e.clientY; wake();
      const sheet = (e.target as Element).closest?.<HTMLElement>(".sheet");
      if (sheet) { const b = sheet.getBoundingClientRect(); sheet.style.setProperty("--mx", `${e.clientX - b.left}px`); sheet.style.setProperty("--my", `${e.clientY - b.top}px`); }
    }, on);
    return () => { off.abort(); cancelAnimationFrame(raf); };
  }, []);
  return (
    <div ref={root} aria-hidden className="cosmos">
      <div className="cosmos-light" />
      {LAYERS.map((l) => <canvas key={l.per} />)}
      {GLINTS.map(([x, y], i) => <i key={x} style={{ left: `${x}%`, top: `${y}%`, animationDelay: `${i * -1.7}s`, animationDuration: `${5 + (i % 4) * 1.6}s` }} />)}
    </div>
  );
}
