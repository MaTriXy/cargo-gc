/**
 * The disk use table: per project, the build directory after a clean build, and after the last
 * commit with plain Cargo and with cargo gc. Each size has a bar relative to plain Cargo's.
 */
import { finalSizes, gib, saving, type Growth } from './growth.ts';
import { esc } from './html.ts';

/** A bar as SVG, sized with an attribute: the page's content security policy forbids style="". */
function bar(kind: 'clean' | 'plain' | 'gc', fraction: number): string {
  const width = Math.max(0, Math.min(1, fraction)) * 100;
  return `<svg class="bar-track" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true"><rect class="bar ${kind}" width="${width.toFixed(2)}" height="10"/></svg>`;
}

function size(kind: 'clean' | 'plain' | 'gc', bytes: number, plainBytes: number): string {
  return `<td class="size ${kind}"><span>${gib(bytes)}</span>${bar(kind, plainBytes === 0 ? 0 : bytes / plainBytes)}</td>`;
}

/** One system's table; the page shows one at a time, and site.js switches between them. */
export function diskTable(
  runs: Growth[],
  caption: { heading: string; note: string; href: string; footnote: string },
  shown: { platform: string; hidden: boolean } = { platform: 'mac', hidden: false },
): string {
  const rows = runs.map((run) => {
    const { cleanBytes, plainBytes, gcBytes } = finalSizes(run);
    const less = saving(run) * 100;
    return `<tr>
        <th scope="row"><a href="${esc(run.repo)}">${esc(run.project)}</a></th>
        ${size('clean', cleanBytes, plainBytes)}
        ${size('plain', plainBytes, plainBytes)}
        ${size('gc', gcBytes, plainBytes)}
        <td class="${less >= 0 ? 'less' : 'more'}">${Math.abs(less).toFixed(1)}%${less >= 0 ? '' : ' more'}</td>
      </tr>`;
  });
  return `<figure class="disk-chart" data-platform="${esc(shown.platform)}"${shown.hidden ? ' hidden' : ''}>
    <figcaption><h2>${esc(caption.heading)}</h2><a href="${esc(caption.href)}">${esc(caption.note)}</a></figcaption>
    <table>
      <colgroup><col class="project"><col><col><col><col class="less-col"></colgroup>
      <thead><tr><th scope="col">Project</th><th scope="col">Clean build</th><th scope="col"><code>cargo build</code></th><th scope="col"><code>cargo&nbsp;gc build</code></th><th scope="col">Less</th></tr></thead>
      <tbody>
      ${rows.join('\n      ')}
      </tbody>
    </table>
    <p class="footnote">${caption.footnote}</p>
  </figure>`;
}
