/**
 * The disk use chart, laid out like git-twig's: per project, its saving, then a bar for the
 * build directory after the last commit with plain Cargo and one with cargo gc, relative to
 * plain Cargo's.
 */
import { finalSizes, gib, saving, type Growth } from './growth.ts';
import { esc } from './html.ts';

type Kind = 'plain' | 'gc';

/** A bar as SVG, sized with an attribute: the page's content security policy forbids style="". */
function bar(kind: Kind, fraction: number): string {
  const width = Math.max(0, Math.min(1, fraction)) * 100;
  return `<svg class="bar-track" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true"><rect class="bar ${kind}" width="${width.toFixed(2)}" height="10"/></svg>`;
}

function barRow(kind: Kind, label: string, bytes: number, full: number): string {
  return `<div class="bar-row ${kind}"><code>${label}</code>${bar(kind, full === 0 ? 0 : bytes / full)}<span>${gib(bytes)}</span></div>`;
}

/** The saving by a project's name; one that rounds to 0.0% either way is no saving. */
function savingLabel(percent: number): string {
  if (Math.abs(percent) < 0.05) return '<span class="none">no saving</span>';
  return percent > 0
    ? `<span class="less">${percent.toFixed(1)}% less</span>`
    : `<span class="more">${(-percent).toFixed(1)}% more</span>`;
}

/** One system's chart; the page shows one at a time, and site.js switches between them. */
export function diskTable(
  runs: Growth[],
  caption: { heading: string; note: string; href: string },
  shown: { platform: string; hidden: boolean } = { platform: 'mac', hidden: false },
): string {
  // Plain Cargo fills the bar, unless cargo gc grew more somewhere: then that run does.
  const scale = Math.max(1, ...runs.map((run) => {
    const { plainBytes, gcBytes } = finalSizes(run);
    return plainBytes === 0 ? 1 : gcBytes / plainBytes;
  }));
  const projects = runs.map((run) => {
    const { plainBytes, gcBytes } = finalSizes(run);
    const full = plainBytes * scale;
    return `<section class="project">
        <div class="project-heading">
          <h3><a href="${esc(run.repo)}">${esc(run.project)}</a></h3>
          ${savingLabel(saving(run) * 100)}
        </div>
        ${barRow('plain', 'cargo build', plainBytes, full)}
        ${barRow('gc', 'cargo gc build', gcBytes, full)}
      </section>`;
  });
  return `<figure class="disk-chart" data-platform="${esc(shown.platform)}"${shown.hidden ? ' hidden' : ''}>
    <figcaption><h2>${esc(caption.heading)}</h2><a href="${esc(caption.href)}">${esc(caption.note)}</a></figcaption>
    <p class="sr-only">Each project's bars are relative to its size with plain Cargo.</p>
      ${projects.join('\n      ')}
  </figure>`;
}
