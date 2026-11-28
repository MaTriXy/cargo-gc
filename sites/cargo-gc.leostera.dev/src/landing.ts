/** The page: what cargo-gc does, onboarding an agent, and the benchmark. */
import { diskTable } from './disk.ts';
import { finalSizes, gib, growths, setup } from './growth.ts';
import { esc } from './html.ts';
import { installCommand, onboardPrompt, REPO } from './onboarding.ts';

const AGENTS = ['claude', 'codex', 'opencode', 'pi'];

/** The headline: the first published run, in numbers. */
const headline = growths[0]!;
const sizes = finalSizes(headline);
export const TAGLINE = 'keeps target/ near the size of a clean build';
export const claim = `Building ${headline.project}'s last ${setup.steps} commits takes target/ from ${gib(sizes.cleanBytes)} to ${gib(sizes.plainBytes)}. Through cargo gc, it stays at ${gib(sizes.gcBytes)}, with no extra rebuilds.`;

const GITHUB_MARK =
  'M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82A7.65 7.65 0 0 1 8 4.73c.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8Z';

export const landing = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#f6f4ee">
<meta name="description" content="Put cargo gc in front of your Cargo commands, and target/ stays near the size of a clean build as you pull, edit and update dependencies. macOS, Linux and Windows.">
<meta property="og:title" content="cargo-gc ${esc(TAGLINE)}">
<meta property="og:description" content="${esc(claim)}">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<link rel="stylesheet" href="/site.css">
<script src="/site.js" defer></script>
<title>cargo-gc ${esc(TAGLINE)}</title>
</head>
<body>
<a class="github-link" href="${REPO}" aria-label="cargo-gc on GitHub" title="cargo-gc on GitHub"><svg width="24" height="24" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="${GITHUB_MARK}"/></svg></a>
<div class="page">
<main>
  <section class="hero" aria-labelledby="title">
    <img class="mark" src="/favicon.svg" width="72" height="72" alt="">
    <h1 id="title">cargo-gc</h1>
    <p class="tagline">${esc(TAGLINE)}</p>
    <p class="description">Every commit you build leaves old artifacts in <code>target/</code>: building ${esc(headline.project)}'s last ${setup.steps} commits takes it from ${gib(sizes.cleanBytes)} to <strong>${gib(sizes.plainBytes)}</strong>. Put <code>cargo gc</code> in front of your Cargo commands, and it stays at <strong>${gib(sizes.gcBytes)}</strong>, with no extra rebuilds.</p>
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
  ${diskTable(growths, {
    heading: 'Disk use',
    note: `after ${setup.steps} commits`,
    href: `${REPO}/blob/main/bench/README.md`,
    footnote: `<code>target/debug</code> after building each project's last ${setup.steps} commits one at a time, oldest first. Clean build: the first of them, from scratch. At every commit, both compiled the same crates.`,
  })}
</main>
<footer>made with &lt;3 by <a href="https://github.com/leostera">@leostera</a> at <a href="https://cloudflare.com">@cloudflare</a></footer>
</div>
</body>
</html>`;
