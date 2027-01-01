import { describe, expect, it } from "vitest";
import { type Axis, MAX_PITCH, clampPitch, nearest, settled, step } from "@/components/planet/motion";

const run = (axis: Axis, target: number, mode: Parameters<typeof step>[2], seconds: number, dt = 0.01) => { for (let t = 0; t < seconds; t += dt) axis = step(axis, target, mode, dt); return axis; };

describe("planet movement", () => {
  it("follows the cursor smoothly rather than jumping", () => {
    const first = step({ angle: 0, speed: 0 }, 0.7, "follow", 0.016);
    expect(first.angle).toBeGreaterThan(0); expect(first.angle).toBeLessThan(0.1);
    expect(run(first, 0.7, "follow", 3).angle).toBeCloseTo(0.7, 2);
  });
  it("keeps turning after a drag, and slows down", () => {
    const after = run({ angle: 0, speed: 3 }, 0, "coast", 0.9);
    expect(after.angle).toBeGreaterThan(1); expect(after.speed).toBeLessThan(1.5);
  });
  it("returns to the logo's position without racing", () => {
    const start = { angle: nearest(2 * Math.PI * 3 + 1), speed: 0 };
    expect(start.angle).toBeCloseTo(1);
    expect(run(start, 0, "rest", 0.3).angle).toBeGreaterThan(0.8);
    expect(settled(run(start, 0, "rest", 12), 0)).toBe(true);
  });
  it("never tips over", () => { expect(clampPitch(9)).toBe(MAX_PITCH); expect(clampPitch(-9)).toBe(-MAX_PITCH); });
});
