"use client";
import { Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { type Axis, type Mode, clampPitch, nearest, settled, step } from "./motion";

/**
 * The logo's planet, in real 3D. The box it is placed in sets its size and position; the picture itself fills
 * the nearest `relative` ancestor, so the stars reach across the whole section.
 * A still picture shows first, and stays if the browser cannot draw 3D or the visitor is saving data.
 */
export function Planet({ hint, pause, play, className = "" }: { hint: string; pause: string; play: string; className?: string }) {
  const stage = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), wake = useRef<() => void>(() => {});
  const moving = useRef(true);
  const [live, setLive] = useState(false), [playing, setPlaying] = useState(true), [ambient, setAmbient] = useState(true);

  useEffect(() => {
    const el = stage.current!, cv = canvas.current!, area = cv.offsetParent as HTMLElement | null;
    const connection = (navigator as { connection?: { saveData?: boolean } }).connection;
    if (!area || connection?.saveData) return;
    const calm = matchMedia("(prefers-reduced-motion: reduce)");
    let gone = false, stop = () => {};

    const start = async () => {
      const { createPlanet } = await import("./scene");
      if (gone) return;
      let planet: ReturnType<typeof createPlanet>;
      try { planet = createPlanet(cv); } catch { return; }
      const listeners = new AbortController(), on = { signal: listeners.signal };
      let yaw: Axis = { angle: 0, speed: 0 }, pitch: Axis = { angle: 0, speed: 0 }, goal = { yaw: 0, pitch: 0 };
      let mode: Mode = "rest", since = 0, clock = 0, last = 0, raf = 0, visible = true, dirty = true;
      let ratio = Math.min(devicePixelRatio || 1, 2), slow = 0, frames = 0, flow = true;
      let drag: { id: number; x: number; y: number } | null = null;

      const measure = () => {
        const a = area.getBoundingClientRect(), b = el.getBoundingClientRect();
        if (!a.width || !a.height) return;
        planet.frame({ width: Math.round(a.width), height: Math.round(a.height), x: b.left - a.left + b.width / 2, y: b.top - a.top + b.height / 2, radius: b.width / 2 }, ratio);
        dirty = true; request();
      };
      const draw = (now: number) => {
        raf = 0;
        const gap = last ? now - last : 16; last = now;
        const dt = Math.min(gap, 50) / 1000;
        if (mode === "follow" && now - since > 2500) { mode = "rest"; goal = { yaw: 0, pitch: 0 }; }
        if (mode === "coast" && now - since > 900) { mode = "rest"; goal = { yaw: 0, pitch: 0 }; yaw.angle = nearest(yaw.angle); }
        // Small steps keep the springs steady when frames are slow.
        for (let i = 0, n = Math.max(1, Math.ceil(dt / 0.01)); i < n; i++) { yaw = step(yaw, goal.yaw, mode, dt / n); pitch = step(pitch, goal.pitch, mode, dt / n); }
        pitch.angle = clampPitch(pitch.angle);
        const flowing = flow && moving.current && !calm.matches;
        if (flowing) clock += dt;
        planet.render(yaw.angle, pitch.angle, yaw.angle * 0.6 + clock * 0.05, clock + 40);
        cv.dataset.yaw = yaw.angle.toFixed(3); cv.dataset.pitch = pitch.angle.toFixed(3);
        if (dirty) { dirty = false; setLive(true); }

        // Slow device: draw fewer pixels, then stop the ambient movement and draw only while someone is exploring.
        frames++; if (gap > 34 && gap < 1000) slow++;
        if (frames >= 40) {
          if (slow > 20) { if (ratio > 0.75) { ratio = Math.max(0.75, ratio * 0.7); measure(); } else { flow = false; setAmbient(false); } }
          frames = 0; slow = 0;
        }
        if (visible && (flowing || mode === "drag" || mode === "coast" || mode === "follow" || !settled(yaw, goal.yaw) || !settled(pitch, goal.pitch))) request(); else last = 0;
      };
      const request = () => { if (!raf && visible && !document.hidden) raf = requestAnimationFrame(draw); };
      wake.current = request;
      const setCalm = () => { setAmbient(flow && !calm.matches); request(); };
      calm.addEventListener("change", setCalm, on); setCalm();

      const size = new ResizeObserver(measure); size.observe(area); size.observe(el);
      const seen = new IntersectionObserver(([e]) => { visible = e.isIntersecting; last = 0; request(); }); seen.observe(area);
      document.addEventListener("visibilitychange", () => { last = 0; request(); }, on);

      area.addEventListener("pointermove", (e) => {
        if (drag) {
          if (e.pointerId !== drag.id) return;
          const r = el.clientWidth / 2;
          goal = { yaw: goal.yaw + (e.clientX - drag.x) / r, pitch: clampPitch(goal.pitch + (e.clientY - drag.y) / r) };
          drag.x = e.clientX; drag.y = e.clientY; request(); return;
        }
        if (e.pointerType !== "mouse" || calm.matches) return;
        const a = area.getBoundingClientRect(), b = el.getBoundingClientRect();
        const x = (e.clientX - b.left - b.width / 2) / (a.width / 2), y = (e.clientY - b.top - b.height / 2) / (a.height / 2);
        goal = { yaw: Math.max(-1, Math.min(1, x)) * 0.75, pitch: Math.max(-1, Math.min(1, y)) * 0.5 };
        mode = "follow"; since = performance.now(); request();
      }, on);
      const home = () => { if (!drag) { mode = "rest"; goal = { yaw: 0, pitch: 0 }; request(); } };
      area.addEventListener("pointerleave", home, on);
      el.addEventListener("pointerdown", (e) => {
        if (e.button || drag) return;
        drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
        goal = { yaw: yaw.angle, pitch: pitch.angle }; mode = "drag"; el.setPointerCapture(e.pointerId); request();
      }, on);
      const release = (e: PointerEvent) => {
        if (drag?.id !== e.pointerId) return;
        drag = null; since = performance.now();
        if (calm.matches) { yaw = { angle: 0, speed: 0 }; pitch = { angle: 0, speed: 0 }; home(); return; }
        mode = "coast"; request();
      };
      el.addEventListener("pointerup", release, on); el.addEventListener("pointercancel", release, on);
      cv.addEventListener("webglcontextlost", () => { setLive(false); stop(); }, on);

      stop = () => { listeners.abort(); size.disconnect(); seen.disconnect(); cancelAnimationFrame(raf); wake.current = () => {}; planet.dispose(); stop = () => {}; };
      measure();
    };
    // The words and buttons come first; the 3D code loads once the page is calm.
    const idle = "requestIdleCallback" in window ? requestIdleCallback(() => void start(), { timeout: 1500 }) : 0;
    const timer = idle ? 0 : window.setTimeout(() => void start(), 300);
    return () => { gone = true; if (idle) cancelIdleCallback(idle); clearTimeout(timer); stop(); };
  }, []);

  const toggle = () => { moving.current = !playing; setPlaying(!playing); wake.current(); };
  return (
    <>
      <canvas ref={canvas} aria-hidden data-live={live} className={`planet-canvas pointer-events-none absolute inset-0 size-full transition-opacity duration-700 ${live ? "opacity-100" : "opacity-0"}`} />
      <div ref={stage} className={`planet-stage absolute aspect-square mix-blend-screen cursor-grab select-none active:cursor-grabbing ${className}`}>
        {/* eslint-disable-next-line @next/next/no-img-element -- already sized and compressed */}
        <img src="/brand/planet.webp" alt="" width={1200} height={1200} draggable={false} fetchPriority="high" className={`pointer-events-none absolute left-1/2 top-1/2 w-[240%] max-w-none -translate-x-1/2 -translate-y-1/2 transition-opacity duration-700 ${live ? "opacity-0" : ""}`} />
      </div>
      {live && (
        <div className="absolute right-3 top-[calc(min(76vw,30rem)-3rem)] z-10 flex min-h-11 items-center rounded-full bg-[#0a0520]/80 text-sm text-lilac lg:bottom-5 lg:right-6 lg:top-auto">
          <span className={`pl-4 ${ambient ? "" : "pr-4"}`}>{hint}</span>
          {ambient && <button type="button" onClick={toggle} aria-label={playing ? pause : play} title={playing ? pause : play} className="flex size-11 items-center justify-center rounded-full hover:text-white">{playing ? <Pause aria-hidden size={18} /> : <Play aria-hidden size={18} />}</button>}
        </div>
      )}
    </>
  );
}
