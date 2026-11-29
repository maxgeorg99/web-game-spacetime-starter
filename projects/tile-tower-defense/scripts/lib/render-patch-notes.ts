import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { BalanceChange } from './patch-notes-balance';
import { displayVersion, notesDir, type Release } from './patch-notes';

function escapeHtml(value: string | number) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function renderArt(kind: 'portrait' | 'upgrade-icon', art?: string) {
  if (!art || !/^[a-z0-9_-]+(?:\/[a-z0-9_-]+)*$/i.test(art)) {
    return '';
  }
  const asset = `art/${art}.png`;
  if (!existsSync(resolve(notesDir, '../public', asset))) {
    return '';
  }
  const size = kind === 'portrait' ? 96 : 36;
  return `<img class="change-${kind}" src="/${asset}" alt="" width="${size}" height="${size}" loading="lazy" decoding="async">`;
}

function renderStats(stats: BalanceChange['stats']) {
  if (!stats.length) {
    return '';
  }
  return `<dl>${stats
    .map(
      ({ label, before, after }) => `<div><dt>${escapeHtml(label)}</dt><dd>
      ${before === undefined ? '' : `<span class="before">${escapeHtml(before)}</span><span class="arrow" aria-label="changed to"> → </span>`}
      ${after === undefined ? '<span>Removed</span>' : `<strong>${escapeHtml(after)}</strong>`}
    </dd></div>`,
    )
    .join('')}</dl>`;
}

function renderLabel({ label, kind }: BalanceChange) {
  return `${escapeHtml(label)}${kind === 'Changed' ? '' : ` <span>${kind}</span>`}`;
}

function renderChange(label: string, body: string, avatar?: string) {
  const portrait = renderArt('portrait', avatar);
  return `<div class="change${portrait ? ' change-with-portrait' : ''}">
    ${portrait}<div><h4>${label}</h4>${body}</div>
  </div>`;
}

function renderBalance(changes: BalanceChange[]) {
  return [...new Set(changes.map((change) => change.section))]
    .map((section) => {
      const entries = changes.filter((change) => change.section === section);
      const renderedTowers = new Set<string>();
      const rows = entries.map((change) => {
        if (!change.tower) {
          return renderChange(renderLabel(change), renderStats(change.stats), change.avatar);
        }
        const { id, label, avatar } = change.tower;
        if (renderedTowers.has(id)) {
          return '';
        }
        renderedTowers.add(id);
        const upgrades = entries
          .filter((entry) => entry.tower?.id === id)
          .map((upgrade) => {
            const icon = renderArt('upgrade-icon', upgrade.icon);
            return `<div class="upgrade-change${icon ? ' upgrade-with-icon' : ''}">
                ${icon}<div><h5>${renderLabel(upgrade)}</h5>${renderStats(upgrade.stats)}</div>
              </div>`;
          })
          .join('');
        return renderChange(escapeHtml(label), upgrades, avatar);
      });
      return `<section class="changes"><h3>${escapeHtml(section)}</h3>${rows.join('')}</section>`;
    })
    .join('');
}

export function renderPatchNotes(releases: Release[]) {
  const css = readFileSync(resolve(notesDir, 'page.css'), 'utf8');
  const archive = releases
    .map(({ version }) => {
      const label = displayVersion(version);
      return `<li><a href="#v${label}">v${label}</a></li>`;
    })
    .join('');
  const articles = releases
    .map(({ version, highlights, changes }) => {
      const label = displayVersion(version);
      const notes = highlights.map((highlight) => `<li>${escapeHtml(highlight)}</li>`).join('');
      return `<article id="v${label}" aria-labelledby="release-${label}">
        <h2 id="release-${label}">v${label}</h2>
        ${notes ? `<h3>Highlights</h3><ul class="highlights">${notes}</ul>` : ''}
        ${renderBalance(changes)}
      </article>`;
    })
    .join('');
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="description" content="Release history and balance changes for Tiled Tower Defense.">
  <title>Patch notes | Tiled Tower Defense</title>
  <link rel="icon" href="/art/keep.png">
  <style>${css}</style>
</head>
<body>
  <header class="masthead">
    <div class="frame">
      <img src="/art/branding/tiled-tower-defense-logo.webp" width="1774" height="887" alt="Tiled Tower Defense">
      <a href="/">Play the game</a>
      <h1>Patch notes</h1>
    </div>
  </header>
  <main class="frame layout">
    <nav aria-label="Release history"><h2>Releases</h2><ul>${archive}</ul></nav>
    <div>${articles}</div>
  </main>
</body>
</html>
`;
}
