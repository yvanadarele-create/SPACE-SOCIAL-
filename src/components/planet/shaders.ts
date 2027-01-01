const common = /* glsl */ `
precision highp float;
float hash(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p) { return noise(p) * .55 + noise(p * 2.1 + 3.) * .3 + noise(p * 4.3 + 7.) * .15; }
float bump(float x, float c, float w) { float d = (x - c) / w; return exp(-d * d); }
// From deep violet, through the logo's magenta, to white-hot.
vec3 heat(float i) {
  vec3 c = mix(vec3(.035, .0, .11), vec3(.36, .03, .62), smoothstep(0., .3, i));
  c = mix(c, vec3(.93, .2, .97), smoothstep(.25, .68, i));
  return mix(c, vec3(1., .9, 1.), smoothstep(.72, 1.25, i));
}
// Brightness of the rings at a radius (planet = 1), measured from the official logo, broken into flowing strands.
float strands(vec2 p, float time) {
  float r = length(p);
  float a = time * .05 / r;
  vec2 d = mat2(cos(a), -sin(a), sin(a), cos(a)) * p / r;
  float w = r + (noise(vec3(d * 1.6, 4.)) - .5) * .05;
  float body = .3 * bump(w, 1.3, .05) + .3 * bump(w, 1.44, .06) + 1.1 * bump(w, 1.68, .075) + .8 * bump(w, 1.88, .05) + .2 * bump(w, 2.03, .07);
  float fine = noise(vec3(d * 1.5, w * 62.)), finer = noise(vec3(d * 2.2 + 9., w * 150.));
  float sweep = .55 + .75 * noise(vec3(d * 1.3 + 2., 1.5));
  return body * (.35 + 1.1 * fine) * (.65 + .6 * finer) * sweep * 1.25 + .3 * pow(fine, 4.) * smoothstep(1.2, 1.3, w) * smoothstep(2.14, 2.05, w);
}
`;

export const planetVertex = /* glsl */ `
varying vec3 vWorld; varying vec3 vNormal2; varying vec3 vLocal;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.);
  vWorld = w.xyz; vNormal2 = normalize(mat3(modelMatrix) * normal); vLocal = position;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

export const planetFragment = /* glsl */ `${common}
uniform float time; uniform mat3 toRings; uniform vec3 key; uniform vec3 fill;
varying vec3 vWorld; varying vec3 vNormal2; varying vec3 vLocal;
void main() {
  vec3 N = normalize(vNormal2), V = normalize(cameraPosition - vWorld);
  // Faint latitude bands and slow swirls give the glass surface something to turn.
  vec3 q = vLocal; float swirl = fbm(q * vec3(2., 3.2, 2.) + 5.);
  float bands = fbm(vec3(q.x * .9, q.y * 9. + swirl * 2.6, q.z * .9));
  float rim = 1. - max(dot(N, V), 0.);
  float d = dot(N, key);
  float lit = smoothstep(-.12, 1., d);

  vec3 P = toRings * N, L = toRings * key;
  // The rings' shadow across the planet.
  float shade = 1.; float tl = -P.y / (abs(L.y) < .001 ? .001 : L.y);
  if (tl > 0.) { float r = length((P + L * tl).xz); shade -= .5 * smoothstep(1.2, 1.45, r) * smoothstep(2.15, 1.95, r); }

  vec3 c = mix(vec3(.03, .004, .085), vec3(.1, .014, .2), bands * (.35 + lit));
  c += vec3(.66, .05, .82) * pow(lit, 2.1) * shade * (.6 + .5 * bands);
  c += vec3(1., .34, 1.) * pow(lit, 5.) * shade * .2;
  // White-hot edge towards the light, violet edge away from it.
  float edge = smoothstep(-.1, .85, dot(N, normalize(vec3(key.xy, 0.))));
  c += vec3(1., .42, 1.) * pow(rim, 3.) * edge * 1.1 + vec3(1., .92, 1.) * pow(rim, 6.) * edge * edge * 2.1;
  c += vec3(.52, .16, 1.) * pow(rim, 3.6) * smoothstep(-.35, .8, dot(N, fill)) * 1.5;

  float fresnel = .07 + .93 * pow(rim, 4.);
  // Brightest just inside the lit edge, with a crisp outer side, like the highlight in the logo.
  float m = length(N.xy - vec2(.04, -.03)), along = dot(normalize(N.xy), normalize(vec2(-.8, .6)));
  c += vec3(1., .5, 1.) * smoothstep(.845, .825, m) * smoothstep(.5, .84, m) * smoothstep(.8, 1., along) * .55;
  // The rings light the surface beside them, in fine arcs that follow their plane.
  float near = exp(-abs(P.y) * 5.5), arcs = noise(vec3(P.xz * .8, P.y * 46.)) * noise(vec3(P.xz * 1.1 + 4., P.y * 17.));
  c += vec3(.62, .07, .8) * near * (.05 + 1.1 * arcs * arcs) * (.45 + .8 * smoothstep(-.3, .8, P.z)) + vec3(.5, .2, .9) * fresnel * near * .25;
  gl_FragColor = vec4(c, 1.);
}`;

export const ringVertex = /* glsl */ `
varying vec2 vPlane; varying vec3 vWorld; varying vec2 vTube;
void main() {
  vPlane = position.xy; vTube = uv;
  vec4 w = modelMatrix * vec4(position, 1.); vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const planetShadow = /* glsl */ `
float planetShadow(vec3 p, vec3 key) { float b = dot(p, key); if (b > 0.) return 1.; return mix(.38, 1., smoothstep(.9, 1.08, length(p - key * b))); }`;

export const bandFragment = /* glsl */ `${common}${planetShadow}
uniform float time; uniform float inner; uniform float outer; uniform vec3 key;
varying vec2 vPlane; varying vec3 vWorld;
void main() {
  float r = length(vPlane), soft = .035;
  float inside = smoothstep(inner, inner + soft, r) * smoothstep(outer, outer - soft, r);
  float i = strands(vPlane, time) * mix(.75, 1., planetShadow(vWorld, key));
  float alpha = inside * clamp(.22 + i * 1.5, 0., .94);
  gl_FragColor = vec4(heat(i) * (.55 + i * .75) * inside, alpha);
}`;

/** The thin bright hoops are real tubes, so they keep their depth even when the rings are seen from the side. */
export const hoopFragment = /* glsl */ `${common}${planetShadow}
uniform float time; uniform vec3 tint; uniform float power; uniform float blue; uniform float seed; uniform vec3 key;
varying vec2 vPlane; varying vec3 vWorld;
void main() {
  vec2 d = normalize(vPlane); float a = time * .03 + seed;
  vec2 e = mat2(cos(a), -sin(a), sin(a), cos(a)) * d;
  float run = mix(.25, 1.15, smoothstep(.25, .75, noise(vec3(e * 1.5, seed))));
  float electric = blue * smoothstep(.15, .95, abs(d.x)) * smoothstep(.3, .7, noise(vec3(d * 1.1, seed + 3.)) + .18);
  vec3 c = mix(tint, vec3(.25, .62, 1.), electric);
  c = mix(c, vec3(1.), .55 * run * power);
  float k = run * power * planetShadow(vWorld, key);
  gl_FragColor = vec4(c * k, clamp(k, 0., 1.));
}`;

/** Light spilling from the rings, in the rings' own plane. */
export const spillFragment = /* glsl */ `${common}
varying vec2 vPlane;
void main() {
  float r = length(vPlane); vec2 d = vPlane / r;
  float g = .2 * bump(r, 1.72, .2) + .1 * bump(r, 1.95, .2) + .07 * bump(r, 2.17, .07);
  gl_FragColor = vec4(vec3(.72, .1, .95) * g * (.5 + noise(vec3(d * 1.3 + 2., 1.5))), 0.);
}`;

export const glowFragment = /* glsl */ `${common}
varying vec2 vPlane;
void main() {
  float r = length(vPlane); vec2 d = vPlane / max(r, .001);
  float side = smoothstep(-.55, 1., dot(d, normalize(vec2(-.8, .6))));
  float away = smoothstep(.1, 1., dot(d, normalize(vec2(.75, -.66))));
  float o = max(r - 1., 0.);
  vec3 c = vec3(.78, .1, .95) * (exp(-o * 9.) * .55 + exp(-o * 2.6) * .2) * side + vec3(.3, .1, .9) * exp(-o * 5.) * .22 * away;
  // The logo's nebula: a cloud behind the lower right, and a fainter one at the upper left.
  float cloud = fbm(vec3(vPlane * 1.5, 2.)) * fbm(vec3(vPlane * 3.1, 8.));
  c += vec3(.62, .05, .82) * cloud * ((1.5 * exp(-dot(vPlane - vec2(1.25, -.8), vPlane - vec2(1.25, -.8)) * 1.3) + 1.3 * exp(-dot(vPlane - vec2(1., -.62), vPlane - vec2(1., -.62)) * 9.)) + .7 * exp(-dot(vPlane - vec2(-1.3, 1.2), vPlane - vec2(-1.3, 1.2)) * .9));
  gl_FragColor = vec4(c * smoothstep(4., 2.2, r), 0.);
}`;

export const pointVertex = /* glsl */ `
attribute float size; attribute vec3 tone; attribute float orbit;
uniform float time; uniform float scale;
varying vec3 vTone;
void main() {
  float a = time * .05 * orbit; vec3 p = position;
  if (orbit > 0.) p.xy = mat2(cos(a), sin(a), -sin(a), cos(a)) * p.xy;
  vTone = tone;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
  gl_PointSize = size * scale;
}`;
export const pointFragment = /* glsl */ `
varying vec3 vTone;
void main() { float d = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vTone * (smoothstep(1., 0., d) * .6 + smoothstep(.6, .1, d)), 0.); }`;
