/** The growth chart as inline SVG: linear axes from zero, one line per way of building. */
import { esc } from './html.ts';
import { gib, type Growth } from './growth.ts';

export const WIDTH = 560;
export const HEIGHT = 250;
export const LEFT = 34;
export const RIGHT = 10;
export const TOP = 32;
export const BOTTOM = 38;

/** An even step for the y axis, in GiB, giving three to six gridlines. */
function gibStep(maxGib: number): number {
  return [0.5, 1, 2, 5, 10, 20, 50].find((step) => maxGib / step <= 6) ?? 100;
}

export function growthChart(growth: Growth): string {
  const { points } = growth;
  const last = points.at(-1)!;
  const maxGib = Math.max(...points.map((p) => p.plainBytes)) / 2 ** 30;
  const step = gibStep(maxGib);
  const topGib = Math.ceil(maxGib / step) * step;
  const x = (index: number) => LEFT + (index / Math.max(points.length - 1, 1)) * (WIDTH - LEFT - RIGHT);
  const y = (bytes: number) => TOP + (1 - bytes / 2 ** 30 / topGib) * (HEIGHT - TOP - BOTTOM);
  const line = (bytes: (p: (typeof points)[number]) => number) =>
    points.map((p, i) => `${x(i).toFixed(1)},${y(bytes(p)).toFixed(1)}`).join(' ');

  const grid = [];
  for (let value = 0; value <= topGib + 1e-9; value += step) {
    const at = y(value * 2 ** 30).toFixed(1);
    grid.push(
      `<line class="grid" x1="${LEFT}" x2="${WIDTH - RIGHT}" y1="${at}" y2="${at}"/>` +
        `<text class="tick" x="${LEFT - 8}" y="${at}" text-anchor="end" dominant-baseline="middle">${value}</text>`,
    );
  }
  const ticks = [1, ...[6, 12, 18, 24].filter((n) => n < points.length), points.length]
    .filter((n, i, all) => all.indexOf(n) === i)
    .map(
      (n) =>
        `<text class="tick" x="${x(n - 1).toFixed(1)}" y="${HEIGHT - BOTTOM + 18}" text-anchor="middle">${n}</text>`,
    );
  const end = (bytes: number, kind: string) =>
    `<circle class="dot ${kind}" cx="${x(points.length - 1).toFixed(1)}" cy="${y(bytes).toFixed(1)}" r="3.5"/>`;
  const title = `${growth.profile}/ size after each of ${growth.project}'s last ${points.length} dependency updates: ${gib(last.plainBytes)} with cargo build, ${gib(last.gcBytes)} with cargo gc build`;
  return `<svg class="chart" viewBox="0 0 ${WIDTH} ${HEIGHT}" role="img" aria-label="${esc(title)}">
  ${grid.join('\n  ')}
  ${ticks.join('\n  ')}
  <text class="tick" x="${LEFT - 8}" y="${TOP - 18}" text-anchor="end">GiB</text>
  <text class="tick" x="${(LEFT + WIDTH - RIGHT) / 2}" y="${HEIGHT - 2}" text-anchor="middle">dependency update</text>
  <polyline class="line plain" points="${line((p) => p.plainBytes)}"/>
  <polyline class="line gc" points="${line((p) => p.gcBytes)}"/>
  ${end(last.plainBytes, 'plain')}
  ${end(last.gcBytes, 'gc')}
</svg>`;
}

/** The same numbers as a table, for screen readers. */
export function growthTable(growth: Growth): string {
  const rows = growth.points
    .map(
      (p) =>
        `<tr><th scope="row">${p.step}</th><td>${gib(p.plainBytes)}, ${p.plainUnits} units</td><td>${gib(p.gcBytes)}, ${p.gcUnits} units</td></tr>`,
    )
    .join('');
  // A table box ignores the height and overflow that hide .sr-only, so a div wraps it.
  return `<div class="sr-only"><table><caption>${esc(growth.profile)}/ after each dependency update</caption><thead><tr><th scope="col">Update</th><th scope="col">cargo build</th><th scope="col">cargo gc build</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}
