/**
 * The mark: a happy cardboard box. On the page it wiggles and grows as builds pile up, then
 * compacts itself with relief (site.css animates it); as the favicon it only smiles.
 */

const INK = '#6b4226';
const TOP = '#f0cf9c';
const LEFT = '#dcac6c';
const RIGHT = '#c28a4f';
const TAPE = '#f7e7c6';

const path = (d: string, fill: string, width = 2.5) =>
  `<path d="${d}" fill="${fill}" stroke="${INK}" stroke-width="${width}" stroke-linejoin="round"/>`;
const line = (d: string, width = 2.2) =>
  `<path d="${d}" stroke="${INK}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;

/** The box, isometric: its top is (48,12) (84,28) (48,44) (12,28), and it stands 36 tall. */
const BOX = [
  path('M12 28 L48 44 L48 80 L12 64Z', LEFT),
  path('M48 44 L84 28 L84 64 L48 80Z', RIGHT),
  path('M48 12 L84 28 L48 44 L12 28Z', TOP),
  // Packing tape along the top seam and down the right face.
  path('M25.9 21.8 L34.1 18.2 L70.1 34.2 L61.9 37.8Z', TAPE, 1.75),
  path('M61.9 37.8 L70.1 34.2 L70.1 70.2 L61.9 73.8Z', TAPE, 1.75),
].join('');

/**
 * Faces are drawn flat, on a 36 by 36 square, and FACE lays them on the box's left side: across
 * it runs (36, 16), from (12, 28), and down it runs (0, 36). The eyes and mouth then slope and
 * shear with the side, as if painted on it.
 */
const FACE = 'matrix(1 0.4444 0 1 12 28)';
const HAPPY = [
  `<circle cx="12.5" cy="16.5" r="2.4" fill="${INK}"/>`,
  `<circle cx="23.5" cy="16.5" r="2.4" fill="${INK}"/>`,
  line('M14.5 22.5 q3.5 4 7 0', 2),
].join('');
const STRAIN = [
  line('M9.8 13.8 L13.8 16.5 L9.8 19.2', 2),
  line('M26.2 13.8 L22.2 16.5 L26.2 19.2', 2),
  line('M13.2 24 q1.2 -1.6 2.4 0 q1.2 1.6 2.4 0 q1.2 -1.6 2.4 0 q1.2 1.6 2.4 0', 1.8),
  // A bead of sweat above the left eye.
  `<path d="M6.4 5.6c1.6 2.2 2.2 3.4 2.2 4.3a2.2 2.2 0 0 1-4.4 0c0-.9.6-2.1 2.2-4.3Z" fill="#8cc6e8" stroke="${INK}" stroke-width="1.2"/>`,
].join('');
const RELIEF = [
  line('M10 17.5 q2.5 -3.6 5 0', 2),
  line('M21 17.5 q2.5 -3.6 5 0', 2),
  `<path d="M14 22 q4 5.5 8 0 q-4 1.4 -8 0Z" fill="${INK}" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>`,
  `<circle cx="8.6" cy="21.6" r="2.3" fill="#e98f6f" fill-opacity=".55"/>`,
  `<circle cx="27.4" cy="21.6" r="2.3" fill="#e98f6f" fill-opacity=".55"/>`,
].join('');
const face = (mood: string, features: string) => `<g class="mark-face ${mood}" transform="${FACE}">${features}</g>`;

/** Puffs of air pushed out as the box compacts, and a glint once it is tidy. */
const PUFFS =
  `<g class="mark-puff left">${line('M7 66 l-6 -3')}${line('M6 73 l-7 0')}${line('M8 80 l-6 3')}</g>` +
  `<g class="mark-puff right">${line('M89 66 l6 -3')}${line('M90 73 l7 0')}${line('M88 80 l6 3')}</g>`;
const GLINT = `<path class="mark-glint" d="M86 8C86.9 12.6 88.4 14.1 93 15C88.4 15.9 86.9 17.4 86 22C85.1 17.4 83.6 15.9 79 15C83.6 14.1 85.1 12.6 86 8Z" fill="#e0a43a" stroke="${INK}" stroke-width="1.2" stroke-linejoin="round"/>`;

/** The page's mark, with the parts site.css animates. */
export function animatedMark(size: number): string {
  return `<svg class="mark" width="${size}" height="${size}" viewBox="0 0 96 96" fill="none" overflow="visible" aria-hidden="true">
<ellipse class="mark-shadow" cx="48" cy="84" rx="30" ry="3.5" fill="#2b2722" fill-opacity=".12"/>
${PUFFS}
<g class="mark-box">${BOX}${face('happy', HAPPY)}${face('strain', STRAIN)}${face('relief', RELIEF)}</g>
${GLINT}
</svg>`;
}

/** public/favicon.svg: the box, smiling. */
export function favicon(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="8 6 80 80" fill="none">${BOX}<g transform="${FACE}">${HAPPY}</g></svg>\n`;
}
