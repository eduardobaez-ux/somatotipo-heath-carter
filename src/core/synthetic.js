// Deterministic synthetic data (seeded PRNG) for demos, tests and performance checks.
// No real person is represented.
// SPDX-License-Identifier: MIT

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function normal(rnd) { let u = 0, v = 0; while (u === 0) u = rnd(); v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
const r1 = v => Math.round(v * 10) / 10, r2 = v => Math.round(v * 100) / 100;

const PROFILES = {
  A: { height: [176, 6], mass: [76, 8], tri: [8, 2.5], sub: [10, 2.5], sup: [7, 2.5], calfsf: [6, 2], arm: [34.5, 2], calf: [37, 2], hum: [7.0, 0.35], fem: [9.9, 0.4] },
  B: { height: [182, 6], mass: [74, 7], tri: [7, 2], sub: [8, 2], sup: [6, 2], calfsf: [5.5, 1.8], arm: [31.5, 2], calf: [36, 2], hum: [6.9, 0.35], fem: [9.6, 0.4] },
  C: { height: [170, 6], mass: [80, 9], tri: [12, 3], sub: [15, 3.5], sup: [11, 3], calfsf: [9, 2.5], arm: [35, 2], calf: [38, 2], hum: [7.1, 0.35], fem: [10.1, 0.4] },
};

/**
 * @param {{n?:number, groups?:string[], seed?:number, visits?:number}} o
 * @returns raw records keyed by interchange COLUMNS
 */
export function syntheticSample({ n = 60, groups = ['Equipo A', 'Equipo B'], seed = 20261126, visits = 1 } = {}) {
  const rnd = mulberry32(seed);
  const keys = Object.keys(PROFILES);
  const out = [];
  for (let i = 0; i < n; i++) {
    const gi = i % groups.length, P = PROFILES[keys[gi % keys.length]];
    const g = k => P[k][0] + P[k][1] * normal(rnd);
    const base = { height: g('height'), tri: g('tri'), sub: g('sub'), sup: g('sup'), calfsf: g('calfsf'), arm: g('arm'), calf: g('calf'), hum: g('hum'), fem: g('fem') };
    base.mass = (base.height / 176) ** 2.2 * g('mass');
    for (let v = 1; v <= visits; v++) {
      const drift = (v - 1) * 0.6; // small training effect per visit
      const d = new Date(Date.UTC(2025, 2 + (v - 1) * 4, 1 + (i % 27)));
      out.push({
        athlete_id: `S${String(i + 1).padStart(4, '0')}`, group: groups[gi], date: d.toISOString().slice(0, 10), visit: v, position: '',
        height_cm: r1(base.height), mass_kg: r1(base.mass + drift * 0.5),
        triceps_mm: r1(Math.max(3, base.tri - drift)), subscapular_mm: r1(Math.max(4, base.sub - drift)),
        supraspinale_mm: r1(Math.max(3, base.sup - drift)), calf_skinfold_mm: r1(Math.max(3, base.calfsf - drift * 0.5)),
        arm_girth_flexed_cm: r1(base.arm + drift * 0.4), calf_girth_cm: r1(base.calf + drift * 0.1),
        humerus_breadth_cm: r2(base.hum), femur_breadth_cm: r2(base.fem),
      });
    }
  }
  return out;
}
