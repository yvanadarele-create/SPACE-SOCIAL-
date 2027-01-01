import {
  BufferAttribute, BufferGeometry, CustomBlending, DoubleSide, Group, Mesh, Matrix3, Matrix4, NormalBlending, OneFactor, OneMinusSrcAlphaFactor,
  PerspectiveCamera, PlaneGeometry, Points, RingGeometry, Scene, ShaderMaterial, SphereGeometry, TorusGeometry, Vector3, WebGLRenderer, ZeroFactor,
} from "three";
import { bandFragment, glowFragment, hoopFragment, planetFragment, planetVertex, pointFragment, pointVertex, ringVertex, spillFragment } from "./shaders";

const DISTANCE = 8.5;
/** How the planet sits in the logo: rings rising to the right, seen from slightly above. */
const LEAN = 0.67, TILT = 0.295;
const KEY = new Vector3(-0.74, 0.5, 0.36).normalize(), FILL = new Vector3(0.72, -0.66, 0.05).normalize();

/** Small repeatable random numbers, so the sky is the same on every visit. */
function random(seed: number) { return () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; }

const additive = { transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor } as const;
const layered = { transparent: true, depthWrite: false, side: DoubleSide, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor } as const;

export type Frame = { width: number; height: number; x: number; y: number; radius: number };

/** `sky: false` leaves out the stars and the clouds, for the app icon. */
export function createPlanet(canvas: HTMLCanvasElement, { sky: stars = true } = {}) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "high-performance", failIfMajorPerformanceCaveat: false });
  renderer.setClearColor(0, 0);
  const scene = new Scene(), camera = new PerspectiveCamera(30, 1, 0.1, 60);
  camera.position.z = DISTANCE;
  const time = { value: 0 }, scale = { value: 1 }, key = { value: KEY };

  // `system` is what the visitor turns. The sphere and every ring are separate shapes inside it.
  const system = new Group(), posed = new Group(), rings = new Group();
  posed.rotation.set(TILT, 0, 0); system.add(posed);
  const lean = new Group(); lean.rotation.z = LEAN; lean.add(posed); system.add(lean); scene.add(system);

  const toRings = { value: new Matrix3() };
  const globe = new Mesh(new SphereGeometry(1, 96, 64), new ShaderMaterial({ vertexShader: planetVertex, fragmentShader: planetFragment, blending: NormalBlending, uniforms: { time, key, fill: { value: FILL }, toRings } }));
  posed.add(globe);

  rings.rotation.x = -Math.PI / 2; rings.scale.setScalar(0.985); posed.add(rings);
  // [inner radius, outer radius, height, lean] — layers sit at slightly different heights.
  ([[1.2, 1.53, -0.022, 0.012], [1.5, 1.8, 0, 0], [1.77, 1.99, 0.02, -0.007], [1.96, 2.15, -0.012, 0.009]] as const).forEach(([inner, outer, z, tip], i) => {
    const band = new Mesh(new RingGeometry(inner, outer, 192, 1), new ShaderMaterial({ ...layered, vertexShader: ringVertex, fragmentShader: bandFragment, uniforms: { time, key, inner: { value: inner }, outer: { value: outer } } }));
    band.position.z = z; band.rotation.y = tip; band.renderOrder = 2 + i; rings.add(band);
  });
  // [radius, thickness, colour, power, how much electric blue, height]
  ([
    [1.25, 0.0022, [0.5, 0.1, 0.8], 0.5, 0, -0.03], [1.37, 0.003, [0.7, 0.12, 0.9], 0.55, 0, -0.02], [1.52, 0.003, [0.75, 0.2, 1], 0.6, 0.2, 0.012],
    [1.645, 0.0075, [1, 0.35, 1], 1, 0, 0.01], [1.7, 0.0115, [1, 0.55, 1], 1.15, 0, 0], [1.765, 0.0045, [0.95, 0.3, 1], 0.9, 0, 0.022],
    [1.875, 0.008, [1, 0.3, 1], 1, 0, 0.025], [1.925, 0.0035, [0.8, 0.25, 1], 0.8, 0.3, 0.008], [2.06, 0.0025, [0.5, 0.25, 1], 0.6, 0.6, -0.02], [2.17, 0.0068, [0.86, 0.66, 1], 1.1, 1, 0],
  ] as const).forEach(([radius, tube, tint, power, blue, z], i) => {
    const hoop = new Mesh(new TorusGeometry(radius, tube, 8, 256), new ShaderMaterial({ ...layered, vertexShader: ringVertex, fragmentShader: hoopFragment, uniforms: { time, key, tint: { value: new Vector3(...tint) }, power: { value: power }, blue: { value: blue }, seed: { value: i * 1.7 } } }));
    hoop.position.z = z; hoop.renderOrder = 10 + i; rings.add(hoop);
  });
  const spill = new Mesh(new RingGeometry(1.02, 2.6, 128, 1), new ShaderMaterial({ ...additive, side: DoubleSide, vertexShader: ringVertex, fragmentShader: spillFragment }));
  spill.renderOrder = 30; rings.add(spill);

  const points = (count: number, seed: number, place: (r: () => number) => [number, number, number], size: (r: () => number) => number, orbiting: boolean, level: number) => {
    const r = random(seed), position = new Float32Array(count * 3), tone = new Float32Array(count * 3), sizes = new Float32Array(count), orbit = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const p = place(r); position.set(p, i * 3); sizes[i] = size(r);
      const k = r(), b = level * (0.25 + 0.75 * r() ** 2);
      tone.set((k < 0.55 ? [0.95, 0.6, 1] : k < 0.8 ? [1, 1, 1] : [0.4, 0.7, 1]).map((v) => v * b), i * 3);
      orbit[i] = orbiting ? 1 / Math.hypot(p[0], p[1]) : 0;
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(position, 3)); g.setAttribute("tone", new BufferAttribute(tone, 3)); g.setAttribute("size", new BufferAttribute(sizes, 1)); g.setAttribute("orbit", new BufferAttribute(orbit, 1));
    const m = new Points(g, new ShaderMaterial({ ...additive, vertexShader: pointVertex, fragmentShader: pointFragment, uniforms: { time, scale } }));
    m.frustumCulled = false; return m;
  };
  const dust = points(420, 11, (r) => { const a = r() * Math.PI * 2, d = 1.25 + 0.98 * r(); return [Math.cos(a) * d, Math.sin(a) * d, (r() - 0.5) * 0.09]; }, (r) => 1.2 + 1.6 * r() ** 3, true, 0.7);
  dust.renderOrder = 31; rings.add(dust);

  // The sky turns less than the planet, and the far stars less than the near ones.
  const sky = (spread: number, z: number) => (r: () => number): [number, number, number] => [(r() - 0.5) * spread * 1.9, (r() - 0.5) * spread, z - r() * 3];
  const far = points(420, 23, sky(17, -7), (r) => 2.2 + 2.6 * r() ** 4, false, 1.5), near = points(60, 37, sky(12, -2.5), (r) => 3.5 + 7 * r() ** 4, false, 1.2);
  if (stars) scene.add(far, near);

  const glow = new Mesh(new PlaneGeometry(8, 8), new ShaderMaterial({ ...additive, vertexShader: ringVertex, fragmentShader: glowFragment }));
  glow.renderOrder = -1; if (stars) scene.add(glow);

  const turn = new Matrix4();
  return {
    renderer,
    frame({ width, height, x, y, radius }: Frame, ratio: number) {
      renderer.setPixelRatio(ratio); renderer.setSize(width, height, false);
      camera.fov = (2 * Math.atan(height / 2 / (radius * DISTANCE)) * 180) / Math.PI; camera.aspect = width / height;
      camera.setViewOffset(width, height, width / 2 - x, height / 2 - y, width, height);
      scale.value = ratio * Math.min(1.25, Math.max(0.9, radius / 190));
    },
    render(yaw: number, pitch: number, spin: number, seconds: number) {
      time.value = seconds;
      system.rotation.set(pitch, yaw, 0, "XYZ"); globe.rotation.y = spin;
      far.rotation.set(pitch * 0.05, yaw * 0.05, 0); near.rotation.set(pitch * 0.14, yaw * 0.14, 0);
      scene.updateMatrixWorld();
      toRings.value.setFromMatrix4(turn.copy(posed.matrixWorld).invert());
      renderer.render(scene, camera);
    },
    dispose() {
      scene.traverse((o) => { if (o instanceof Mesh || o instanceof Points) { o.geometry.dispose(); (o.material as ShaderMaterial).dispose(); } });
      renderer.dispose();
    },
  };
}
