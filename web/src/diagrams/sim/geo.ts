/**
 * Globe geometry (spec §3.4, §7 "3D"): lat/lon to a point on a unit-scaled
 * sphere, and lifted great-circle arcs that never dip under the surface.
 * Pure (plain arrays), so it is unit-tested without WebGL.
 */
export type V3 = [number, number, number];

/** Same orientation as three.js SphereGeometry: lon 0 faces −x … the prototype's convention. */
export function ll(lat: number, lon: number, r = 1): V3 {
  const phi = ((90 - lat) * Math.PI) / 180;
  const th = ((lon + 180) * Math.PI) / 180;
  return [-r * Math.sin(phi) * Math.cos(th), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(th)];
}

const len = (v: V3) => Math.hypot(v[0], v[1], v[2]);
const unit = (v: V3): V3 => {
  const l = len(v);
  return [v[0] / l, v[1] / l, v[2] / l];
};
export const angle = (a: V3, b: V3): number => {
  const ua = unit(a);
  const ub = unit(b);
  return Math.acos(Math.min(1, Math.max(-1, ua[0] * ub[0] + ua[1] * ub[1] + ua[2] * ub[2])));
};

/**
 * Points along the great circle from a to b, lifted by a sine profile whose
 * height grows with the angle: r(t) = R·base + h·sin(πt).
 */
export function arcPoints(a: V3, b: V3, R = 1, segments = 96, base = 1.004): V3[] {
  const ua = unit(a);
  const ub = unit(b);
  const ang = angle(ua, ub);
  const h = 0.025 + ang * 0.16;
  const out: V3[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    let p: V3;
    if (ang < 1e-6) p = ua;
    else {
      const s0 = Math.sin((1 - t) * ang) / Math.sin(ang);
      const s1 = Math.sin(t * ang) / Math.sin(ang);
      p = [ua[0] * s0 + ub[0] * s1, ua[1] * s0 + ub[1] * s1, ua[2] * s0 + ub[2] * s1];
    }
    const r = R * base + h * Math.sin(Math.PI * t);
    const u = unit(p);
    out.push([u[0] * r, u[1] * r, u[2] * r]);
  }
  return out;
}

/** Camera polar angle that frames a leg's midpoint latitude (polar routes seen from above). */
export function framingPolar(mid: V3): number {
  const lat = Math.asin(unit(mid)[1]);
  return Math.min(1.35, Math.max(0.5, Math.PI / 2 - lat));
}
