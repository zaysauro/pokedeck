import * as THREE from "three";
import { CARD_H, CARD_W } from "./card";

/** Everything here is in "stage" space: the user is at the origin looking at -Z, y = 0 is the desk top. */
export interface Pose { p: THREE.Vector3; q: THREE.Quaternion }
export const pose = (): Pose => ({ p: new THREE.Vector3(), q: new THREE.Quaternion() });

export const DESK = { inner: 0.29, outer: 0.88, arc: THREE.MathUtils.degToRad(86) };
const TILT = THREE.MathUtils.degToRad(24);
const MAX_ANGLE = THREE.MathUtils.degToRad(66);
const STEP = CARD_W + 0.011;
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);

const capacity = (r: number) => Math.floor((2 * MAX_ANGLE * r) / STEP) + 1;

/** Rows as arcs around the user, so every card is within arm's reach and faces them. */
export function deskLayout(n: number): Pose[] {
  const radii = n <= 9 ? [0.5] : n <= 26 ? [0.45, 0.555] : n <= 44 ? [0.42, 0.525, 0.63] : [0.41, 0.515, 0.62, 0.725];
  const total = radii.reduce((s, r) => s + capacity(r), 0);
  const counts = radii.map((r) => Math.min(capacity(r), Math.floor((n * capacity(r)) / total)));
  for (let left = n - counts.reduce((a, b) => a + b, 0), i = radii.length - 1; left > 0; i = (i + radii.length - 1) % radii.length) {
    if (counts[i] < capacity(radii[i])) { counts[i]++; left--; }
  }
  const out: Pose[] = [];
  // far row first: the deck reads left to right, top to bottom
  for (let row = radii.length - 1; row >= 0; row--) {
    const r = radii[row], c = counts[row], step = STEP / r;
    for (let i = 0; i < c; i++) {
      const a = (i - (c - 1) / 2) * step;
      const q = new THREE.Quaternion().setFromAxisAngle(Y, -a).multiply(new THREE.Quaternion().setFromAxisAngle(X, -(Math.PI / 2 - TILT)));
      out.push({ p: new THREE.Vector3(Math.sin(a) * r, (CARD_H / 2) * Math.sin(TILT) + 0.004, -Math.cos(a) * r), q });
    }
  }
  return out;
}

export const FAN_SIZE = 7;
/** Offset of fan card `i` of `n` from the hand, in the fan's own frame (+Z faces the holder). */
export function fanOffset(i: number, n: number, out: Pose): Pose {
  const c = i - (n - 1) / 2;
  const a = -c * 0.155;
  const R = 0.2;
  out.p.set(-Math.sin(a) * R, Math.cos(a) * R - R + 0.075, c * 0.0014);
  out.q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), a);
  return out;
}

export const onDesk = (p: THREE.Vector3) => {
  const r = Math.hypot(p.x, p.z);
  return r > DESK.inner && r < DESK.outer && Math.abs(Math.atan2(p.x, -p.z)) < DESK.arc;
};
