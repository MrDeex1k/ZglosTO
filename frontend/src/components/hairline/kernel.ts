/*
 * A typed subset of the Hairline kernel: the isometric camera, rounded rings,
 * the 700ms lift tween, one shared frame loop and the pointer, as used by the
 * figures in this folder.
 *
 * Ported from @lucasmarkes/hairline (src/core), MIT License,
 * Copyright (c) 2026 Lucas Marques. https://github.com/lucasmarkes/hairline
 *
 * Every figure is drawn in a 400 × 320 viewBox. World space is x/y on the
 * ground and z up; at Cam(45, 0.5, S) +x runs down to the right and +y down to
 * the left, so solids are appended by ascending x + y. Styling lives in
 * App.css under [data-hairline]: figures only set classes (sil, hi, lo, nf,
 * dash), never colours.
 */

export type Point = readonly [number, number];
export interface RingSample {
  readonly u: number;
  readonly v: number;
  readonly nu: number;
  readonly nv: number;
}
export interface Camera {
  readonly az: number;
  readonly k: number;
  readonly S: number;
  ox: number;
  oy: number;
}
export type Projector = (x: number, y: number, z: number) => Point;

/** list[i], which must exist: figures index their own fixed arrays. */
export function item<T>(list: readonly T[], i: number): T {
  const value = list[i];
  if (value === undefined) throw new RangeError(`hairline: no item ${i}`);
  return value;
}

export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const rad = (d: number) => (d * Math.PI) / 180;
const r2 = (n: number) => Math.round(n * 100) / 100;

export const poly = (pts: readonly Point[]) =>
  'M' + pts.map((p) => `${r2(p[0])} ${r2(p[1])}`).join('L') + 'Z';
export const open = (pts: readonly Point[]) =>
  pts.length < 2 ? '' : 'M' + pts.map((p) => `${r2(p[0])} ${r2(p[1])}`).join('L');
export const seg = (a: Point, b: Point) => `M${r2(a[0])} ${r2(a[1])}L${r2(b[0])} ${r2(b[1])}`;

export const Cam = (azDeg: number, k: number, S: number): Camera => ({
  az: rad(azDeg),
  k,
  S,
  ox: 0,
  oy: 0,
});

export function proj(C: Camera): Projector {
  const c = Math.cos(C.az);
  const s = Math.sin(C.az);
  const zf = Math.sqrt(1 - C.k * C.k);
  return (x, y, z) => {
    const X = x * c - y * s;
    const Y = x * s + y * c;
    return [C.ox + C.S * X, C.oy + C.S * (Y * C.k - z * zf)];
  };
}

/** The world [x, y] under a screen point, on the plane at height z. */
export function unproj(C: Camera, sx: number, sy: number, z: number): Point {
  const c = Math.cos(C.az);
  const s = Math.sin(C.az);
  const zf = Math.sqrt(1 - C.k * C.k);
  const X = (sx - C.ox) / C.S;
  const Y = ((sy - C.oy) / C.S + z * zf) / C.k;
  return [X * c + Y * s, -X * s + Y * c];
}

/** Centres the screen box of the given world points on (cx, cy). It never scales. */
export function fit(
  C: Camera,
  pts: readonly (readonly [number, number, number])[],
  cx: number,
  cy: number,
) {
  C.ox = 0;
  C.oy = 0;
  const P = proj(C);
  let a = 1e9;
  let b = -1e9;
  let c = 1e9;
  let d = -1e9;
  for (const [x, y, z] of pts) {
    const q = P(x, y, z);
    a = Math.min(a, q[0]);
    b = Math.max(b, q[0]);
    c = Math.min(c, q[1]);
    d = Math.max(d, q[1]);
  }
  C.ox = cx - (a + b) / 2;
  C.oy = cy - (c + d) / 2;
}

export function rrect(
  u0: number,
  v0: number,
  u1: number,
  v1: number,
  r: number,
  n = 4,
): RingSample[] {
  const radius = Math.max(0, Math.min(r, (u1 - u0) / 2, (v1 - v0) / 2));
  const out: RingSample[] = [];
  const corners: [number, number, number][] = [
    [u1 - radius, v1 - radius, 0],
    [u0 + radius, v1 - radius, 90],
    [u0 + radius, v0 + radius, 180],
    [u1 - radius, v0 + radius, 270],
  ];
  for (const [cu, cv, a0] of corners)
    for (let k = 0; k <= n; k++) {
      const a = rad(a0 + (90 * k) / n);
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      out.push({ u: cu + radius * ca, v: cv + radius * sa, nu: ca, nv: sa });
    }
  return out;
}

export function circ(R: number, n = 96): RingSample[] {
  const out: RingSample[] = [];
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    out.push({ u: R * ca, v: R * sa, nu: ca, nv: sa });
  }
  return out;
}

export function hull(input: readonly Point[]): Point[] {
  const pts = input.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: Point, a: Point, b: Point) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: Point[] = [];
  const up: Point[] = [];
  for (const p of pts) {
    while (lo.length > 1 && cross(item(lo, lo.length - 2), item(lo, lo.length - 1), p) <= 0)
      lo.pop();
    lo.push(p);
  }
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = item(pts, i);
    while (up.length > 1 && cross(item(up, up.length - 2), item(up, up.length - 1), p) <= 0)
      up.pop();
    up.push(p);
  }
  lo.pop();
  up.pop();
  return lo.concat(up);
}

export const ringAt = (P: Projector, ring: readonly RingSample[], z: number) =>
  ring.map((q) => P(q.u, q.v, z));

/** Whether a ring sample faces the camera. */
export const facing = (C: Camera) => {
  const s = Math.sin(C.az);
  const c = Math.cos(C.az);
  return (q: RingSample) => q.nu * s + q.nv * c >= -1e-6;
};

/** The one cyclic run of samples that pass keep. */
export function run(ring: readonly RingSample[], keep: (q: RingSample) => boolean): RingSample[] {
  const n = ring.length;
  let s = -1;
  for (let i = 0; i < n; i++)
    if (keep(item(ring, i)) && !keep(item(ring, (i + n - 1) % n))) {
      s = i;
      break;
    }
  if (s < 0) return n > 0 && keep(item(ring, 0)) ? ring.slice() : [];
  const out: RingSample[] = [];
  for (let k = 0; k < n && keep(item(ring, (s + k) % n)); k++) out.push(item(ring, (s + k) % n));
  return out;
}

/* The discrete clock: a 700ms tween on the lift curve (.32, .72, 0, 1). */

function bezier(x1: number, y1: number, x2: number, y2: number) {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const X = (u: number) => ((ax * u + bx) * u + cx) * u;
  const Y = (u: number) => ((ay * u + by) * u + cy) * u;
  return (t: number) => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    let lo = 0;
    let hi = 1;
    let u = t;
    for (let i = 0; i < 24; i++) {
      if (X(u) < t) lo = u;
      else hi = u;
      u = (lo + hi) / 2;
    }
    return Y(u);
  };
}
const EASE_LIFT = bezier(0.32, 0.72, 0, 1);

let reduced = false;

export interface Tween {
  from: number;
  to: number;
  t0: number;
  readonly dur: number;
}
export const tween = (v: number, dur = 700): Tween => ({ from: v, to: v, t0: -1e9, dur });
export const tval = (tw: Tween, now: number) => {
  const p = clamp((now - tw.t0) / tw.dur, 0, 1);
  return tw.from + (tw.to - tw.from) * (reduced ? 1 : EASE_LIFT(p));
};
export const tset = (tw: Tween, to: number, now: number, delay: number) => {
  if (tw.to === to) return;
  tw.from = tval(tw, now);
  tw.to = to;
  tw.t0 = now + delay;
};
export const tdone = (tw: Tween, now: number) => reduced || now >= tw.t0 + tw.dur;

/* Drawing */

const NS = 'http://www.w3.org/2000/svg';
export function mk(
  tag: string,
  attrs: Record<string, string | number>,
  parent: Element,
): SVGElement {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, String(attrs[k]));
  parent.appendChild(e);
  return e;
}

/* Life: one requestAnimationFrame loop shared by every figure, asleep when off screen or at rest. */

type Tick = (dt: number, now: number) => boolean;
interface Board {
  readonly stage: Element;
  readonly tick: Tick;
  vis: boolean;
  awake: boolean;
}

let boards: Board[] = [];
let raf = 0;
let last = 0;
let io: IntersectionObserver | null = null;
let rm: MediaQueryList | null = null;

function frame() {
  const now = performance.now();
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1e3));
  last = now;
  let awake = false;
  for (const b of boards.slice())
    if (b.vis && b.awake) {
      b.awake = b.tick(dt, now);
      awake = awake || b.awake;
    }
  raf = awake ? requestAnimationFrame(frame) : 0;
}

function wake(b: Board) {
  b.awake = true;
  if (!raf) {
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }
}

const onMotion = () => {
  reduced = rm?.matches ?? false;
  boards.forEach(wake);
};

function start() {
  if (io) return;
  io = new IntersectionObserver(
    (entries) => {
      for (const e of entries)
        for (const b of boards)
          if (b.stage === e.target) {
            b.vis = e.isIntersecting;
            if (b.vis) wake(b);
          }
    },
    { rootMargin: '80px' },
  );
  rm = matchMedia('(prefers-reduced-motion: reduce)');
  reduced = rm.matches;
  rm.addEventListener('change', onMotion);
}

function stop() {
  if (raf) cancelAnimationFrame(raf);
  raf = 0;
  io?.disconnect();
  io = null;
  rm?.removeEventListener('change', onMotion);
  rm = null;
}

/** Joins the frame loop; tick returns true while it still moves. */
export function register(stage: Element, tick: Tick) {
  start();
  const b: Board = { stage, tick, vis: false, awake: true };
  boards.push(b);
  io?.observe(stage);
  tick(0, performance.now());
  let gone = false;
  return {
    wake: () => {
      if (!gone) wake(b);
    },
    unregister: () => {
      if (gone) return;
      gone = true;
      boards = boards.filter((x) => x !== b);
      io?.unobserve(stage);
      if (!boards.length) stop();
    },
  };
}

/** Pointer moves and leaves, in viewBox units. A touch lingers 1.4s before it lets go. */
export function pointer(stage: HTMLElement, on: { move: (p: Point) => void; leave: () => void }) {
  let tm = 0;
  // A collapsed stage (display: none, zero-size layout) has no viewBox mapping.
  const pt = (e: PointerEvent): Point | null => {
    const r = stage.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return null;
    return [((e.clientX - r.left) / r.width) * 400, ((e.clientY - r.top) / r.height) * 320];
  };
  const move = (e: PointerEvent) => {
    window.clearTimeout(tm);
    const p = pt(e);
    if (p !== null) on.move(p);
  };
  const down = (e: PointerEvent) => {
    window.clearTimeout(tm);
    // Touch implicitly captures the pointer on the element that was hit (often the <svg>).
    // Release it there so the stage keeps receiving pointerleave.
    const target = e.target;
    if (
      e.pointerType !== 'mouse' &&
      target instanceof Element &&
      target.hasPointerCapture(e.pointerId)
    ) {
      target.releasePointerCapture(e.pointerId);
    }
    const p = pt(e);
    if (p !== null) on.move(p);
  };
  const leave = (e: PointerEvent) => {
    window.clearTimeout(tm);
    tm = window.setTimeout(on.leave, e.pointerType === 'mouse' ? 0 : 1400);
  };
  stage.addEventListener('pointermove', move);
  stage.addEventListener('pointerdown', down);
  stage.addEventListener('pointerleave', leave);
  return () => {
    window.clearTimeout(tm);
    stage.removeEventListener('pointermove', move);
    stage.removeEventListener('pointerdown', down);
    stage.removeEventListener('pointerleave', leave);
  };
}
