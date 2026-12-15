/**
 * Street sign: a row of five pavement slabs along a kerb, a post carrying a
 * blank street-name plate, and a traffic cone. Point at a slab and the cone
 * hops onto it, its slab taking the highlight from the plate: the stretch
 * being reported. Let go and the cone returns to the middle slab.
 *
 * The hit test reads the slabs where they rest, so the moving cone never
 * steals the pointer. Drawn in the Hairline style (see kernel.ts).
 */
import {
  Cam,
  circ,
  clamp,
  facing,
  fit,
  hull,
  item,
  mk,
  open,
  pointer,
  poly,
  proj,
  register,
  ringAt,
  rrect,
  run,
  seg,
  tdone,
  tset,
  tval,
  tween,
  unproj,
  type Point,
  type Projector,
  type RingSample,
} from './kernel';

const N = 5;
const SW = 30;
const SD = 34;
const HS = [2, 3.2, 2.4, 3.6, 2.6] as const;
const slabHeight = (i: number) => item(HS, i);
const REST = 2;
const HOP = 10;
const KY = SD + 1;
const KD = 6;
const KH = 4.5;
const PX = 6;
const PY = 2;
const PR = 1.6;
const PH = 80;
const PL = { u0: PX + 3, u1: PX + 51, v0: 58, v1: 76 };
const CY = SD / 2;
const CB = 6.5;
const CR0 = 5.4;
const CR1 = 1.1;
const CH = 24;

/** A ring moved to (x, y), keeping its normals. */
const at = (ring: readonly RingSample[], x: number, y: number) =>
  ring.map((q) => ({ u: q.u + x, v: q.v + y, nu: q.nu, nv: q.nv }));

/** A box's silhouette and the crease along its front top edge. */
function box(
  P: Projector,
  front: (q: RingSample) => boolean,
  ring: readonly RingSample[],
  z0: number,
  z1: number,
) {
  return {
    sil: poly(hull(ringAt(P, ring, z0).concat(ringAt(P, ring, z1)))),
    cr: open(ringAt(P, run(ring, front), z1)),
  };
}

const coneR = (z: number) => CR0 + (CR1 - CR0) * clamp((z - 1.2) / (CH - 1.2), 0, 1);
/** Unit-centred cone rings, built once: drawing only translates them each frame. */
const CONE_BASE_RING = circ(CR0, 48);
const CONE_TOP_RING = circ(CR1, 48);

/** Draws the figure into svg and makes stage answer the pointer. Returns the tear-down. */
export function mountStreetSign(stage: HTMLElement, svg: SVGSVGElement): () => void {
  const C = Cam(45, 0.5, 1.8);
  fit(
    C,
    [
      [-2, -2, 0],
      [N * SW + 2, -2, 0],
      [N * SW + 2, KY + KD, -KH],
      [-2, KY + KD, -KH],
      [PX, PY, PH],
      [PL.u1, PY, PL.v1],
      [75, CY, CH + 20],
    ],
    200,
    166,
  );
  const P = proj(C);
  const front = facing(C);
  const g = mk('g', {}, svg);

  const slabs: SVGElement[] = [];
  for (let i = 0; i < N; i++) {
    const h = slabHeight(i);
    const b = box(P, front, rrect(i * SW + 0.8, 0, (i + 1) * SW - 0.8, SD, 2.2, 3), 0, h);
    const grp = mk('g', {}, g);
    slabs.push(mk('path', { d: b.sil, class: 'sil' }, grp));
    mk('path', { d: b.cr, class: 'nf lo' }, grp);
    const joint = seg(P(i * SW + SW / 2, 2, h), P(i * SW + SW / 2, SD - 2, h));
    mk('path', { d: joint, class: 'nf lo dash' }, grp);
  }

  const kerb = box(P, front, rrect(-1, KY, N * SW + 1, KY + KD, 1.4, 3), -KH, 1.5);
  mk('path', { d: kerb.sil, class: 'sil' }, g);
  mk('path', { d: kerb.cr, class: 'nf lo' }, g);

  const post = box(P, front, at(circ(PR, 24), PX, PY), slabHeight(0), PH);
  mk('path', { d: post.sil, class: 'sil' }, g);
  const cap = poly([P(PX - PR, PY, PH), P(PX, PY, PH + 1.8), P(PX + PR, PY, PH)]);
  mk('path', { d: cap, class: 'nf' }, g);
  const face = (y: number) => (q: RingSample) => P(q.u, y, q.v);
  const plateRing = rrect(PL.u0, PL.v0, PL.u1, PL.v1, 2.4, 4);
  const inset = rrect(PL.u0 + 2.4, PL.v0 + 2.4, PL.u1 - 2.4, PL.v1 - 2.4, 1, 4);
  mk('path', { d: poly(plateRing.map(face(PY - 1.2))), class: 'lo' }, g);
  const plate = mk('path', { d: poly(plateRing.map(face(PY))), class: 'sil hi' }, g);
  mk('path', { d: poly(inset.map(face(PY))), class: 'nf' }, g);
  for (const v of [PL.v0 + 3, PL.v1 - 3])
    mk('path', { d: seg(P(PX + PR, PY, v), P(PL.u0, PY, v)), class: 'nf' }, g);

  const cone = mk('g', {}, g);
  const footSil = mk('path', { class: 'sil' }, cone);
  const footCr = mk('path', { class: 'nf lo' }, cone);
  const body = mk('path', { class: 'sil' }, cone);
  const bands = [9, 15].map((height) => ({
    height,
    lo: circ(coneR(height), 48),
    hi: circ(coneR(height + 3.2), 48),
    el: mk('path', { class: 'nf' }, cone),
  }));
  const tip = mk('path', { class: 'nf lo' }, cone);
  const footRing = rrect(-CB, -CB, CB, CB, 1.6, 3);

  function drawCone(x: number, z: number) {
    const f = box(P, front, at(footRing, x, CY), z, z + 1.2);
    footSil.setAttribute('d', f.sil);
    footCr.setAttribute('d', f.cr);
    const b0 = at(CONE_BASE_RING, x, CY);
    const b1 = at(CONE_TOP_RING, x, CY);
    body.setAttribute('d', poly(hull(ringAt(P, b0, z + 1.2).concat(ringAt(P, b1, z + CH)))));
    for (const { height: h, lo: loRing, hi: hiRing, el } of bands) {
      const lo = run(at(loRing, x, CY), front);
      const hi = run(at(hiRing, x, CY), front);
      el.setAttribute('d', poly(ringAt(P, lo, z + h).concat(ringAt(P, hi, z + h + 3.2).reverse())));
    }
    tip.setAttribute('d', open(ringAt(P, run(b1, front), z + CH)));
  }

  const cx = (i: number) => i * SW + SW / 2;
  const tx = tween(cx(REST));
  const tz = tween(slabHeight(REST));

  const board = register(stage, (_dt, now) => {
    const x = tval(tx, now);
    const span = tx.to - tx.from;
    const p = span === 0 ? 1 : clamp((x - tx.from) / span, 0, 1);
    drawCone(x, tval(tz, now) + HOP * Math.sin(Math.PI * p));
    return !tdone(tx, now) || !tdone(tz, now);
  });

  function hit([sx, sy]: Point) {
    if (!Number.isFinite(sx) || !Number.isFinite(sy)) return -1;
    const [x, y] = unproj(C, sx, sy, 3);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return -1;
    if (x < 0 || x > N * SW || y < -4 || y > KY + KD) return -1;
    return clamp(Math.floor(x / SW), 0, N - 1);
  }

  let active = -1;
  function setActive(a: number) {
    if (a === active) return;
    active = a;
    const i = a < 0 ? REST : a;
    const now = performance.now();
    tset(tx, cx(i), now, 0);
    tset(tz, slabHeight(i), now, 0);
    slabs.forEach((s, k) => s.classList.toggle('hi', k === a));
    plate.classList.toggle('hi', a < 0);
    board.wake();
  }

  const release = pointer(stage, {
    move: (p) => setActive(hit(p)),
    leave: () => setActive(-1),
  });

  return () => {
    release();
    board.unregister();
    svg.replaceChildren();
  };
}
