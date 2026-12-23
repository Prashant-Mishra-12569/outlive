/**
 * Draws the arches and the ball with WebGL. It is written by hand, without a 3D library,
 * because the whole object is two arches, a floor and a ball: a few KB, not hundreds.
 *
 * The still shadows come from light.png. Only the shadow of the ball is worked out live.
 */
import { ARCHES, BALL, EDGE, FLOOR, HALF, LEG, LIGHT, SUN, mesh, type Vec } from './shape';

export type { Vec };
export interface Colours { page: Vec; ink: Vec; ball: Vec }
export interface Frame { ball: Vec; /** How the ball has turned, 3 by 3. */ turn: Float32Array; show: boolean; yaw: number; pitch: number }

const number = (n: number) => n.toFixed(4);
const vec = (v: readonly number[]) => `vec${v.length}(${v.map(number).join(',')})`;

const SHARED = `#version 300 es
precision highp float;
uniform vec3 uBall, uPage, uInk, uGreen, uEye;
uniform float uShow;
const vec3 SUN = ${vec(SUN)};
const float R = ${number(BALL)};
const float SKY = 0.55, DAY = 0.625;

float arch(vec3 p) {
  float d = 1e3;
  ${ARCHES.map((a) => `{ float ring = p.y > ${number(LEG)} ? length(p.xy - vec2(0., ${number(LEG)})) : abs(p.x);
    vec2 q = vec2(abs(ring - ${number(a.radius)}) - ${number(HALF - EDGE)}, abs(p.z - ${number(a.z)}) - ${number(a.depth - EDGE)});
    d = min(d, length(max(q, 0.)) + min(max(q.x, q.y), 0.) - ${number(EDGE)}); }`).join('\n  ')}
  return d;
}
// How much of the light the ball hides at a point.
vec2 hidden(vec3 p, vec3 n) {
  vec3 to = uBall - p; float l = max(length(to), R * 1.001);
  float sky = max(dot(n, to / l), 0.) * R * R / (l * l);
  float along = dot(to, SUN), off = sqrt(max(dot(to, to) - along * along, 0.));
  float sun = along > 0. ? 1. - smoothstep(-1., 1., (off - R) / (along * 0.17 + 0.02)) : 0.;
  return vec2(sky, sun) * uShow;
}
vec3 plaster(float light) {
  // The shade is a little green, like the ink. The light side is paper white.
  float l = 1. - pow(1. - min(max(light, 0.) * 1.08, 1.), 1.9);
  return mix(vec3(0.84, 1., 0.92), vec3(1.), l) * l;
}
vec3 screen(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, 0.), vec3(1. / 2.4)) - 0.055, step(0.0031308, c)); }
`;

const ARCH_V = SHARED + `
in vec3 aPoint, aNormal; uniform mat4 uCamera; uniform sampler2D uLight;
centroid out vec3 vPoint, vNormal; centroid out vec2 vLight;
void main() {
  vPoint = aPoint; vNormal = aNormal;
  vLight = texelFetch(uLight, ivec2(gl_VertexID % ${LIGHT.width}, ${LIGHT.floor} + gl_VertexID / ${LIGHT.width}), 0).rg;
  gl_Position = uCamera * vec4(aPoint, 1.);
}`;
const ARCH_F = SHARED + `
centroid in vec3 vPoint, vNormal; centroid in vec2 vLight; out vec4 colour;
void main() {
  vec3 n = normalize(vNormal);
  vec2 ball = hidden(vPoint, n);
  float light = SKY * vLight.x * (1. - ball.x) + DAY * max(dot(n, SUN), 0.) * vLight.y * (1. - ball.y);
  vec3 c = plaster(light) + uGreen * ball.x * 0.45 * vLight.x;
  colour = vec4(screen(c), 1.);
}`;

const FLOOR_V = SHARED + `
in vec2 aPoint; uniform mat4 uCamera; out vec2 vPoint;
void main() { vPoint = aPoint; gl_Position = uCamera * vec4(aPoint.x, 0., aPoint.y, 1.); }`;
const FLOOR_F = SHARED + `
in vec2 vPoint; uniform sampler2D uLight; uniform vec2 uSize; uniform float uNoise; out vec4 colour;
void main() {
  // The floor is the page itself: we draw only its shadow, so there is never an edge.
  vec2 at = (vPoint - ${vec(FLOOR.slice(0, 2))}) / ${vec(FLOOR.slice(2))};
  vec2 saved = textureLod(uLight, vec2(at.x, (at.y * ${LIGHT.floor}. ) / float(textureSize(uLight, 0).y)), 0.).rg;
  vec2 ball = hidden(vec3(vPoint.x, 0., vPoint.y), vec3(0., 1., 0.));
  float light = SKY * saved.x * (1. - ball.x) + DAY * SUN.y * saved.y * (1. - ball.y);
  float open = SKY + DAY * SUN.y;
  vec2 edge = smoothstep(vec2(0.), vec2(0.2), at) * smoothstep(vec2(0.), vec2(0.2), 1. - at);
  // The shadow also ends softly at the sides of the picture.
  vec2 side = gl_FragCoord.xy / uSize; side = smoothstep(vec2(0.), vec2(0.16), side) * smoothstep(vec2(0.), vec2(0.16), 1. - side);
  float fade = edge.x * edge.y * side.x * side.y;
  float dark = clamp(1. - screen(vec3(light / open)).r, 0., 1.) * 0.72 * fade;
  float glow = ball.x * 0.34 * fade;
  vec3 ink = screen(uInk * 1.4 + 0.012), green = screen(uGreen);
  // A little noise, smaller than one step of colour, so that soft shadows have no stripes.
  dark = max(dark + (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 160. * fade * uNoise, 0.);
  float a = dark + glow * (1. - dark);
  colour = vec4(ink * dark * (1. - glow) + green * glow, a);
}`;

const BALL_V = SHARED + `
in vec2 aPoint; uniform mat4 uCamera; uniform vec3 uRight, uUp; out vec3 vPoint;
void main() {
  vPoint = uBall + (uRight * aPoint.x + uUp * aPoint.y) * R * 1.12 + normalize(uEye - uBall) * R * 0.2;
  gl_Position = uCamera * vec4(vPoint, 1.);
}`;
const BALL_F = SHARED + `
in vec3 vPoint; uniform sampler2D uLight; uniform mat3 uTurn; uniform mat4 uCamera; out vec4 colour;
vec2 saved(vec2 p) {
  vec2 at = clamp((p - ${vec(FLOOR.slice(0, 2))}) / ${vec(FLOOR.slice(2))}, 0.002, 0.996);
  return textureLod(uLight, vec2(at.x, at.y * ${LIGHT.floor}. / float(textureSize(uLight, 0).y)), 0.).rg;
}
// What the shiny skin of the ball sees in one direction: the room, the floor or an arch.
vec3 mirror(vec3 p, vec3 d) {
  float t = 0.05, floorAt = d.y < -0.001 ? -p.y / d.y : 1e3;
  for (int i = 0; i < 26; i++) {
    float near = arch(p + d * t);
    if (near < 0.02) {
      vec3 h = p + d * t; vec2 e = vec2(0.02, 0.);
      vec3 n = normalize(vec3(arch(h + e.xyy) - arch(h - e.xyy), 0.001, arch(h + e.yyx) - arch(h - e.yyx)));
      return plaster(SKY * 0.7 + DAY * max(dot(n, SUN), 0.));
    }
    t += near;
    if (t > min(floorAt, 14.)) break;
  }
  if (floorAt < 1e2) {
    vec3 h = p + d * floorAt; vec2 s = saved(h.xz), b = hidden(vec3(h.x, 0., h.z), vec3(0., 1., 0.));
    return uPage * (SKY * s.x * (1. - b.x) + DAY * SUN.y * s.y * (1. - b.y));
  }
  vec3 room = mix(uPage * 0.82, uPage * 0.42, smoothstep(0.0, 0.9, d.y));
  // One big soft window, where the sun is.
  vec3 side = normalize(cross(SUN, vec3(0., 1., 0.))), top = cross(side, SUN);
  vec2 w = vec2(dot(d, side), dot(d, top)) / max(dot(d, SUN), 0.01);
  float pane = dot(d, SUN) > 0. ? smoothstep(0.42, 0.34, length(max(abs(w) - vec2(0.12, 0.2), 0.)) + 0.12) : 0.;
  return room + pane * 9.;
}
void main() {
  vec3 look = normalize(vPoint - uEye), oc = uEye - uBall;
  float b = dot(oc, look), c = dot(oc, oc) - R * R, h = b * b - c;
  // A soft rim instead of a hard cut, so that the edge is smooth on every screen.
  float off = sqrt(max(dot(oc, oc) - b * b, 0.));
  float cover = clamp((R - off) / max(fwidth(off), 1e-5) + 0.5, 0., 1.);
  if (cover <= 0.) discard;
  vec3 p = uEye + look * (-b - sqrt(max(h, 0.)));
  vec3 n = normalize(p - uBall);

  // Two fine rings pressed into the skin, the lines of the logo. They show that the ball rolls.
  vec3 own = n * uTurn;
  float ring = abs(own.x) * R, second = abs(own.x - 0.3) * R;
  float wide = fwidth(own.x) * R;
  float cut = max(1. - smoothstep(0.018, 0.018 + wide * 1.5, ring), 1. - smoothstep(0.018, 0.018 + wide * 1.5, second));

  float open = 1.;
  for (int i = 1; i <= 4; i++) { float s = float(i) * 0.32; open -= max(s - arch(p + n * s), 0.) * 0.32 / float(i); }
  open = clamp(open, 0.25, 1.);
  float shadow = 1., t = 0.1;
  for (int i = 0; i < 18; i++) { float d = arch(p + SUN * t); shadow = min(shadow, 0.5 + 0.5 * d / (0.16 * t)); if (shadow < 0. || t > 9.) break; t += clamp(d, 0.06, 1.2); }
  shadow = smoothstep(0., 1., clamp(shadow, 0., 1.));

  vec2 under = saved(uBall.xz);
  float up = 0.5 + 0.5 * n.y;
  float sky = mix(0.42 * under.x, 1., up) * open;
  float day = max(dot(n, SUN), 0.) * shadow;
  // Light that comes through the skin makes the green fresh and not black in the shade.
  vec3 body = uGreen * (sky * 0.74 + day * 1.05 + 0.06) + uGreen * uGreen * 0.5 * (1. - up);
  body *= 1. - cut * 0.42;

  float edge = pow(1. - max(dot(n, -look), 0.), 5.);
  vec3 shine = mirror(p + n * 0.02, reflect(look, n)) * mix(0.06, 0.7, edge) * (0.35 + 0.65 * min(open, 0.4 + 0.6 * shadow));
  vec3 c2 = body + shine * (1. - cut * 0.5);
  c2 = c2 / (1. + max(c2 - 0.8, 0.) * 0.6);

  vec4 clip = uCamera * vec4(p, 1.);
  gl_FragDepth = clip.z / clip.w * 0.5 + 0.5;
  colour = vec4(screen(c2), 1.) * cover;
}`;

function program(gl: WebGL2RenderingContext, vertex: string, fragment: string) {
  const p = gl.createProgram()!;
  for (const [type, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, text); gl.compileShader(s); gl.attachShader(p, s);
  }
  gl.bindAttribLocation(p, 0, 'aPoint'); gl.bindAttribLocation(p, 1, 'aNormal');
  gl.linkProgram(p);
  return p;
}
/** The graphics chip prepares the drawing in the background. We only ask if it is ready, so the page never freezes. */
async function finished(gl: WebGL2RenderingContext, p: WebGLProgram) {
  const quiet = gl.getExtension('KHR_parallel_shader_compile');
  while (quiet && !gl.isContextLost() && !gl.getProgramParameter(p, quiet.COMPLETION_STATUS_KHR)) await new Promise((next) => setTimeout(next, 16));
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    throw new Error(gl.getAttachedShaders(p)!.map((s) => gl.getShaderInfoLog(s)).join('\n') || 'The 3D picture did not start');
  }
  const places = new Map<string, WebGLUniformLocation | null>();
  return { p, at: (name: string) => { if (!places.has(name)) places.set(name, gl.getUniformLocation(p, name)); return places.get(name)!; } };
}

const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: Vec): Vec => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };

/** Width divided by height of the picture. */
export const SHAPE = 1.2;
const MIDDLE: Vec = [0.75, 3.15, 0.6], AWAY = 27, WIDE = 11.6, TALL = 9.7;

/** The camera looks at the middle. The whole object fits in any shape of picture. */
function camera(yaw: number, pitch: number, shape: number) {
  const back: Vec = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
  const eye: Vec = [MIDDLE[0] + back[0] * AWAY, MIDDLE[1] + back[1] * AWAY, MIDDLE[2] + back[2] * AWAY];
  const right = unit(cross([0, 1, 0], back)), up = cross(back, right);
  const f = AWAY / (Math.max(TALL, WIDE / shape) / 2), near = 12, far = 48;
  const z = (far + near) / (near - far), w = 2 * far * near / (near - far);
  const x = [right, up, back].map((axis) => -dot(axis, eye));
  return {
    eye, right, up,
    matrix: new Float32Array([0, 1, 2].flatMap((i) => [right[i]! * f / shape, up[i]! * f, back[i]! * z, -back[i]!])
      .concat([x[0]! * f / shape, x[1]! * f, x[2]! * z + w, -x[2]!])),
  };
}

/** Where the camera stands when nobody moves it. */
export const REST = { yaw: 0.27, pitch: 0.17 };

export interface Drawing { draw(frame: Frame): void; size(width: number, height: number, dots: number): void }

/**
 * Returns undefined when this device cannot draw it well. Then the page keeps its still picture.
 * With still, it draws on any device and the picture can be saved.
 */
export async function prepare(canvas: HTMLCanvasElement | OffscreenCanvas, light: string, colours: Colours, still = false): Promise<Drawing | undefined> {
  const gl = (canvas as OffscreenCanvas).getContext('webgl2', {
    alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'low-power',
    failIfMajorPerformanceCaveat: !still, preserveDrawingBuffer: still,
  });
  if (!gl) return undefined;
  // Some browsers imitate a missing graphics chip with the main processor. That is slow, so keep the picture.
  const chip = String(gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER));
  if (!still && /swiftshader|llvmpipe|software|basic render/i.test(chip)) { gl.getExtension('WEBGL_lose_context')?.loseContext(); return undefined; }
  const picture = await createImageBitmap(await (await fetch(light)).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  if (gl.isContextLost()) return undefined;

  const started = [program(gl, FLOOR_V, FLOOR_F), program(gl, ARCH_V, ARCH_F), program(gl, BALL_V, BALL_F)];
  const parts = await Promise.all(started.map((p) => finished(gl, p)));
  const shape = mesh();
  const fill = (place: number, data: Float32Array, each: number) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(place); gl.vertexAttribPointer(place, each, gl.FLOAT, false, 0, 0);
  };
  const [fx, fz, fw, fd] = FLOOR;
  const floor = gl.createVertexArray(); gl.bindVertexArray(floor);
  fill(0, new Float32Array([fx, fz, fx + fw, fz, fx, fz + fd, fx + fw, fz + fd]), 2);
  const arches = gl.createVertexArray(); gl.bindVertexArray(arches);
  fill(0, shape.points, 3); fill(1, shape.normals, 3);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, shape.triangles, gl.STATIC_DRAW);
  const ball = gl.createVertexArray(); gl.bindVertexArray(ball);
  fill(0, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), 2);

  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, gl.RGB, gl.UNSIGNED_BYTE, picture);
  for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, name, value);
  gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  return {
    size(width, height, dots) {
      canvas.width = Math.round(width * dots); canvas.height = Math.round(height * dots);
      gl.viewport(0, 0, canvas.width, canvas.height);
    },
    draw({ ball: at, turn, show, yaw, pitch }) {
      const view = camera(yaw, pitch, canvas.width / canvas.height);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      parts.forEach(({ p, at: place }, i) => {
        if (i === 2 && !show) return;
        gl.useProgram(p);
        gl.uniformMatrix4fv(place('uCamera'), false, view.matrix);
        gl.uniform3fv(place('uBall'), at); gl.uniform3fv(place('uEye'), view.eye); gl.uniform1f(place('uShow'), show ? 1 : 0);
        gl.uniform3fv(place('uPage'), colours.page); gl.uniform3fv(place('uInk'), colours.ink); gl.uniform3fv(place('uGreen'), colours.ball);
        if (i === 0) { gl.uniform2f(place('uSize'), canvas.width, canvas.height); gl.uniform1f(place('uNoise'), still ? 0 : 1); gl.depthMask(false); gl.bindVertexArray(floor); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.depthMask(true); }
        if (i === 1) { gl.bindVertexArray(arches); gl.drawElements(gl.TRIANGLES, shape.triangles.length, gl.UNSIGNED_SHORT, 0); }
        if (i === 2) {
          gl.uniform3fv(place('uRight'), view.right); gl.uniform3fv(place('uUp'), view.up); gl.uniformMatrix3fv(place('uTurn'), false, turn);
          gl.bindVertexArray(ball); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        }
      });
    },
      };
}
