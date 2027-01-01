/** How the planet follows the visitor: springs towards the cursor, keeps its momentum after a drag, then drifts home. */
export type Mode = "rest" | "follow" | "drag" | "coast";
export type Axis = { angle: number; speed: number };
export const MAX_PITCH = 1.15;

const spring: Record<Exclude<Mode, "coast">, [stiffness: number, damping: number]> = { rest: [3.2, 3.4], follow: [16, 7], drag: [260, 30] };

export function step(axis: Axis, target: number, mode: Mode, dt: number): Axis {
  if (mode === "coast") { const speed = axis.speed * Math.exp(-dt * 1.3); return { angle: axis.angle + speed * dt, speed }; }
  const [k, c] = spring[mode];
  const speed = axis.speed + (k * (target - axis.angle) - c * axis.speed) * dt;
  return { angle: axis.angle + speed * dt, speed };
}
/** The same direction, expressed as the shortest way round, so the planet never unwinds several turns. */
export const nearest = (angle: number) => angle - Math.round(angle / (2 * Math.PI)) * 2 * Math.PI;
export const clampPitch = (v: number) => Math.max(-MAX_PITCH, Math.min(MAX_PITCH, v));
export const settled = (a: Axis, target: number) => Math.abs(a.angle - target) < 0.0008 && Math.abs(a.speed) < 0.0015;
