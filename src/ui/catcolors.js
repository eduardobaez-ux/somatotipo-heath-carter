// Colours for the 13 categories: hue runs around the somatochart (ids 1–12 follow the chart
// clockwise from the endomorph-ectomorph axis); central is neutral grey. SPDX-License-Identifier: MIT
import { CATEGORIES } from '../core/classify.js';

const hsl2hex = (h, s, l) => {
  s /= 100; l /= 100;
  const k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = n => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1))))).toString(16).padStart(2, '0');
  return `#${f(0)}${f(8)}${f(4)}`;
};
export const CAT_COLOR = Object.fromEntries(CATEGORIES.map(c => [c.key,
  c.key === 'central' ? '#9a9a9a' : hsl2hex(((c.id - 1) * 30 + 15) % 360, 55, c.id % 2 ? 42 : 60)]));
