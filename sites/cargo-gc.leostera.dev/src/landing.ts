/** The page: what cargo gc does, onboarding an agent, the benchmark, and how it works. */
import { growthChart, growthTable } from './chart.ts';
import { gib, growth, RESULTS_PATH } from './growth.ts';
import { esc } from './html.ts';
import { installCommand, onboardPrompt, REPO } from './onboarding.ts';

const AGENTS = ['claude', 'codex', 'opencode', 'pi'];

const POINTS: { title: string; text: string }[] = [
  {
    title: 'Keeps what you build',
    text: 'Cargo logs every unit a build checks, fresh or not. cargo gc reads that log, so what your branches, features and profiles use stays, and the next build stays fresh.',
  },
  {
    title: 'Ages by change, not by time',
    text: 'A generation is a build that needed something new. Edits and rebuilds age nothing; dependency bumps and toolchain updates do. By default, a unit goes after 8 generations unused.',
  },
  {
    title: 'Only ever costs a rebuild',
    text: 'It removes only the units and incremental caches it recognizes, never while Cargo holds the build directory, one rename per unit. Whatever goes, Cargo rebuilds when needed.',
  },
];

const USAGE = `cargo gc build --release
cargo gc test
cargo gc clippy --all-targets
cargo gc          # only collect`;

const last = growth.points.at(-1)!;
const resultsUrl = `${REPO}/blob/main/${RESULTS_PATH}`;

const GITHUB_MARK =
  'M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82A7.65 7.65 0 0 1 8 4.73c.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8Z';

export const landing = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#f6f4ee">
<meta name="description" content="cargo gc runs any Cargo command, then removes the build artifacts no recent build used. target/ stops growing with every dependency bump. macOS, Linux and Windows.">
<meta property="og:title" content="cargo gc: generational garbage collection for target/">
<meta property="og:description" content="target/ stops growing with every dependency bump. What you build next stays fresh.">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<link rel="stylesheet" href="/site.css">
<script src="/site.js" defer></script>
<title>cargo gc: generational garbage collection for target/</title>
</head>
<body>
<a class="github-link" href="${REPO}" aria-label="cargo-gc on GitHub" title="cargo-gc on GitHub"><svg width="24" height="24" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="${GITHUB_MARK}"/></svg></a>
<div class="page">
<main>
  <section class="hero" aria-labelledby="title">
    <img class="mark" src="/favicon.svg" width="72" height="72" alt="">
    <h1 id="title">cargo gc</h1>
    <p class="tagline">generational garbage collection for target/</p>
    <p class="description">Every dependency bump leaves another build of everything that depends on it in <code>target/</code>, forever. Put <code>cargo gc</code> in front of your Cargo commands and it removes what no recent build used. What you build next stays fresh.</p>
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
  <figure class="growth">
    <figcaption>
      <h2><code>target/${esc(growth.profile)}</code> across ${esc(growth.project)}’s last ${growth.points.length} dependency updates</h2>
      <ul class="legend">
        <li class="plain"><code>cargo build</code> <strong>${gib(last.plainBytes)}</strong> · ${last.plainUnits.toLocaleString('en-US')} units</li>
        <li class="gc"><code>cargo gc build</code> <strong>${gib(last.gcBytes)}</strong> · ${last.gcUnits.toLocaleString('en-US')} units</li>
      </ul>
    </figcaption>
    ${growthChart(growth)}
    ${growthTable(growth)}
    <p class="method">Each update is a commit that changed <a href="${esc(growth.repo)}">${esc(growth.project)}</a>’s Cargo.lock, built with <code>cargo build</code> and <code>cargo gc build</code> in separate target directories. Cargo ${esc(growth.cargo.split(' ')[1] ?? '')}, ${esc(growth.machine)}, default <code>--keep ${growth.keep}</code>. <a href="${resultsUrl}">Raw data</a> · <a href="${REPO}/blob/main/bench/README.md">method</a>.</p>
  </figure>
  <ul class="points">
${POINTS.map((p) => `    <li><h2>${p.title}</h2><p>${p.text}</p></li>`).join('\n')}
  </ul>
  <section class="usage" aria-labelledby="usage">
    <h2 id="usage">Put it in front of any Cargo command</h2>
    <pre><code>${esc(USAGE)}</code></pre>
    <p>Same output, colors, progress bar and exit code. One line when it removed something. <a href="${REPO}#readme">The README</a> has the options and how it works.</p>
  </section>
</main>
<footer>made with &lt;3 by <a href="https://github.com/leostera">@leostera</a> at <a href="https://cloudflare.com">@cloudflare</a></footer>
</div>
</body>
</html>`;
