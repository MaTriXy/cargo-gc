/** The page: what cargo-gc does, onboarding an agent, and the benchmark of each system. */
import { diskTable } from './disk.ts';
import { largestSaving, platforms } from './growth.ts';
import { esc } from './html.ts';
import { animatedMark } from './mark.ts';
import { installCommand, onboardPrompt, REPO, SITE } from './onboarding.ts';

const AGENTS = ['claude', 'codex', 'opencode', 'pi'];

const GITHUB_MARK =
  'M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82A7.65 7.65 0 0 1 8 4.73c.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8Z';

export const TAGLINE = 'Autocompactable ./target dir for cargo projects';

/** The page opens on macOS until site.js finds the visitor's system. */
const [first] = platforms;
const saving = (id: string) => largestSaving(platforms.find((p) => p.id === id)!.runs);
/** The pitch, with the saving as given: a number, or the HTML site.js updates. */
export const description = (percent: string) =>
  `With cargo-gc, your agents can continuously build your cargo projects and use up to ${percent}% less space on disk. Imagine all the builds you could now run!`;

const ICONS: Record<string, string> = { mac: 'apple', linux: 'linux', windows: 'windows' };

const platformSwitch = `<div class="platform-switch" role="group" aria-label="Operating system">
    ${platforms
      .map(
        (p) =>
          `<button type="button" data-platform="${p.id}" data-saving="${saving(p.id)}" aria-label="${esc(p.label)}" title="${esc(p.label)}" aria-pressed="${p === first}"><img src="/${ICONS[p.id]}.svg" width="20" height="20" alt=""></button>`,
      )
      .join('\n    ')}
  </div>`;

const tables = platforms
  .map((p) =>
    diskTable(
      p.runs,
      {
        heading: 'Disk use',
        note: `${p.label}, after ${p.setup.steps} commits`,
        href: `${REPO}/blob/main/bench/README.md`,
        footnote: `<code>target/debug</code> after building each project's last ${p.setup.steps} commits one at a time, oldest first, on ${esc(p.machine)}. Clean build: the first of them, from scratch. At every commit, both compiled the same crates.`,
      },
      { platform: p.id, hidden: p !== first },
    ),
  )
  .join('\n  ');

export const landing = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#f6f4ee">
<meta name="description" content="${esc(description(String(saving(first!.id))))}">
<meta property="og:title" content="cargo-gc: ${esc(TAGLINE)}">
<meta property="og:description" content="${esc(description(String(saving(first!.id))))}">
<meta property="og:type" content="website">
<meta property="og:url" content="${SITE}/">
<meta property="og:image" content="${SITE}/og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<link rel="stylesheet" href="/site.css">
<script src="/site.js" defer></script>
<title>cargo-gc: ${esc(TAGLINE)}</title>
</head>
<body>
<a class="github-link" href="${REPO}" aria-label="cargo-gc on GitHub" title="cargo-gc on GitHub"><svg width="24" height="24" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="${GITHUB_MARK}"/></svg></a>
<div class="page">
<main>
  <section class="hero" aria-labelledby="title">
    ${animatedMark(96)}
    <h1 id="title">cargo-gc</h1>
    <p class="tagline">${esc(TAGLINE)}</p>
    <p class="description">${description(`<span class="saving">${saving(first!.id)}</span>`)}</p>
    <div class="onboard-action">
      <button class="onboard" type="button" data-copy="${esc(onboardPrompt)}" data-copied="Setup prompt copied: paste it into your agent">
        <span>Set it up with your agent</span><span class="marks">${AGENTS.map((a) => `<img src="/logos/${a}.svg" width="22" height="22" alt="">`).join('')}</span>
      </button>
      <p class="copy-toast" role="status" hidden></p>
    </div>
    <p class="install">or install it yourself: <button class="install-command" type="button" title="Copy the install command" data-copy="${esc(installCommand)}" data-copied="Install command copied"><code>${installCommand
      .split(' ')
      .map((word) => `<span>${esc(word)}</span>`)
      .join(' ')}</code></button></p>
  </section>
  <section class="benchmarks" aria-label="Disk use on each operating system">
  ${platformSwitch}
  ${tables}
  </section>
</main>
<footer>made with &lt;3 by <a href="https://github.com/leostera">@leostera</a> at <a href="https://cloudflare.com">@cloudflare</a></footer>
</div>
</body>
</html>`;
