#!/usr/bin/env node
/**
 * Static site generator: merges templates/ + data/ + static/ into dist/.
 * No dependencies — plain Node (>= 20).
 *
 * Usage: node scripts/build.mjs
 */

import { readFile, writeFile, mkdir, cp, readdir, rm, rename } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const DIST_BOSTROT = path.join(ROOT, 'dist-bostrot');

const github = JSON.parse(
  await readFile(path.join(ROOT, 'data', 'github.json'), 'utf8')
);
const featured = JSON.parse(
  await readFile(path.join(ROOT, 'data', 'featured.json'), 'utf8')
);
const extras = JSON.parse(
  await readFile(path.join(ROOT, 'data', 'extras.json'), 'utf8')
);
const experience = JSON.parse(
  await readFile(path.join(ROOT, 'data', 'experience.json'), 'utf8')
);

// GitHub's linguist colors for the languages that actually appear in the data.
const LANG_COLORS = {
  Dart: '#00B4AB',
  TypeScript: '#3178c6',
  JavaScript: '#f1e05a',
  'C#': '#178600',
  'C++': '#f34b7d',
  C: '#555555',
  Rust: '#dea584',
  Java: '#b07219',
  Kotlin: '#A97BFF',
  Python: '#3572A5',
  HTML: '#e34c26',
  CSS: '#663399',
  Shell: '#89e051',
  Dockerfile: '#384d54',
  PHP: '#4F5D95',
  Go: '#00ADD8',
};

const esc = (s) =>
  String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

const fmt = (n) => n.toLocaleString('en-US');

const starIcon =
  '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M8 .25a.75.75 0 0 1 .673.418l1.882 3.815 4.21.612a.75.75 0 0 1 .416 1.279l-3.046 2.97.719 4.192a.75.75 0 0 1-1.088.791L8 12.347l-3.766 1.98a.75.75 0 0 1-1.088-.79l.72-4.194L.818 6.374a.75.75 0 0 1 .416-1.28l4.21-.611L7.327.668A.75.75 0 0 1 8 .25z"/></svg>';
const forkIcon =
  '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M5 5.372v.878c0 .414.336.75.75.75h4.5a.75.75 0 0 0 .75-.75v-.878a2.25 2.25 0 1 1 1.5 0v.878a2.25 2.25 0 0 1-2.25 2.25h-1.5v2.128a2.251 2.251 0 1 1-1.5 0V8.5h-1.5A2.25 2.25 0 0 1 3.5 6.25v-.878a2.25 2.25 0 1 1 1.5 0zM5 3.25a.75.75 0 1 0-1.5 0 .75.75 0 0 0 1.5 0zm6.75.75a.75.75 0 1 0 0-1.5.75.75 0 0 0 0 1.5zm-3 8.75a.75.75 0 1 0-1.5 0 .75.75 0 0 0 1.5 0z"/></svg>';

const langDot = (language) => {
  if (!language) return '';
  const color = LANG_COLORS[language] ?? '#8a94ab';
  return `<span class="lang"><i style="background:${color}"></i>${esc(language)}</span>`;
};

const repoByName = new Map(github.repos.map((r) => [r.name, r]));

/* ---------- featured cards ---------- */

// A card shows on both sites unless its "sites" list names only one
// (bostrot.html hard-codes its own Sennit tile, for example).
const onSite = (site) => (p) => !p.sites || p.sites.includes(site);

const renderFeatured = (projects) => projects
  .map((p) => {
    const live = repoByName.get(p.repo);
    const links = [
      ...p.links,
      { label: 'GitHub', url: live?.url ?? `https://github.com/bostrot/${p.repo}` },
    ]
      .map(
        (l) =>
          `<a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label)} ↗</a>`
      )
      .join('');
    const tags = p.tags
      .map((t) => `<span>${esc(t)}</span>`)
      .join('');
    const stats = live
      ? `<div class="repo-stats">
          <span class="stars">${starIcon}${fmt(live.stars)}</span>
          <span>${forkIcon}${fmt(live.forks)}</span>
        </div>
        ${langDot(live.language)}`
      : '';
    const rel = github.releases?.[p.repo];
    const metaBits = [];
    if (rel?.downloads) metaBits.push(`${fmt(rel.downloads)} downloads`);
    if (rel?.count) metaBits.push(`${rel.count} releases`);
    if (rel?.latestTag) metaBits.push(`latest ${rel.latestTag} (${rel.latestAt})`);
    const pulls = extras.docker?.repos?.[p.repo];
    if (pulls) metaBits.push(`${fmt(pulls)} Docker pulls`);
    const metaLine = metaBits.length
      ? `<p class="feat-meta mono">${metaBits.join(' · ')}</p>`
      : '';
    return `<article class="feat-card reveal">
      <div>
        <h3><a href="${esc(live?.url ?? `https://github.com/bostrot/${p.repo}`)}" target="_blank" rel="noopener">${esc(p.title)}</a></h3>
        <p class="feat-blurb">${esc(p.blurb)}</p>
        ${metaLine}
        <div class="tags mono">${tags}</div>
        <div class="feat-links mono">${links}</div>
      </div>
      <div class="feat-side">${stats}</div>
    </article>`;
  })
  .join('\n');
const featuredHtml = renderFeatured(featured.projects.filter(onSite('erictrenkel')));
const bostrotFeatured = featured.projects.filter(onSite('bostrot'));
const bostrotFeaturedHtml = renderFeatured(bostrotFeatured);

/* ---------- repo grid (everything not featured, min 2 stars) ---------- */

const featuredNames = new Set(featured.projects.map((p) => p.repo));
const gridRepos = github.repos
  .filter((r) => !featuredNames.has(r.name) && r.stars >= 2 && r.name !== 'portfolio-v2' && r.name !== 'portfolio' && r.name !== 'bostrot')
  .slice(0, 9);

const reposHtml = gridRepos
  .map(
    (r) => `<a class="repo-card reveal" href="${esc(r.url)}" target="_blank" rel="noopener">
      <h4>${esc(r.name)}</h4>
      <p>${esc(r.description ?? '')}</p>
      <div class="repo-foot">
        ${langDot(r.language)}
        <div class="repo-stats">
          <span class="stars">${starIcon}${fmt(r.stars)}</span>
          <span>${forkIcon}${fmt(r.forks)}</span>
        </div>
      </div>
    </a>`
  )
  .join('\n');

/* ---------- download counter ----------
   Release downloads only. Docker Hub pulls are shown on their own next to
   it, so adding them in here would count them twice. */

const totalDownloads = github.totals.releaseDownloads ?? 0;
const totalDownloadsK = `${Math.floor(totalDownloads / 1000)}k`;

/* ---------- experience (shared by index + CV) ---------- */

const subContent = (s) =>
  s
    .replaceAll('{{TOTAL_STARS}}', fmt(Number(`${Math.floor(github.totals.stars / 100) * 100}`)))
    .replaceAll('{{WSL_DOWNLOADS}}', fmt(Math.floor((github.releases?.['wslmanager']?.downloads ?? 0) / 1000) * 1000))
    .replaceAll('{{WSL_STARS}}', fmt(Math.floor((repoByName.get('wslmanager')?.stars ?? 0) / 100) * 100));

const experienceHtml = experience.entries
  .map(
    (e) => `        <article class="tl-item reveal">
          <div class="tl-meta mono">${esc(e.period)}</div>
          <div class="tl-card">
            <h3>${esc(e.title).replaceAll('&amp;amp;', '&amp;')}</h3>
            <p class="tl-org">${esc(e.org)}</p>
            <ul>
${e.bullets.map((b) => `              <li>${esc(subContent(b))}</li>`).join('\n')}
            </ul>
            <div class="tags mono">
              ${e.tags.map((t) => `<span>${esc(t)}</span>`).join('')}
            </div>
          </div>
        </article>`
  )
  .join('\n\n');

const cvExperienceHtml = experience.entries
  .map(
    (e) => `  <div class="job">
    <div class="job-head"><h3>${esc(e.title)}</h3><span class="period">${esc(e.period)}</span></div>
    <p class="job-org">${esc(e.org)}</p>
    <ul>
${e.bullets.map((b) => `      <li>${esc(subContent(b))}</li>`).join('\n')}
    </ul>
    <p class="tags">${e.tags.map(esc).join(' · ')}</p>
  </div>`
  )
  .join('\n');

/* ---------- writing section ---------- */

const writingHtml = (extras.blog?.posts ?? [])
  .map(
    (p) => `        <a class="post-card reveal" href="${esc(p.url)}" target="_blank" rel="noopener">
          <span class="post-date mono">${esc(p.date ?? '')}</span>
          <span class="post-title">${esc(p.title)}</span>
        </a>`
  )
  .join('\n');

const pubdevMonthly = Object.values(extras.pubdev?.packages ?? {}).reduce(
  (s, p) => s + (p.downloads30d ?? 0),
  0
);
const elsewhereBits = [];
if (extras.stackoverflow)
  elsewhereBits.push(
    `<a href="https://stackoverflow.com/users/5237072/bostrot" target="_blank" rel="noopener">${fmt(extras.stackoverflow.reputation)} Stack Overflow reputation</a>`
  );
if (pubdevMonthly)
  elsewhereBits.push(
    `<a href="https://pub.dev/publishers/bostrot.com/packages" target="_blank" rel="noopener">${fmt(pubdevMonthly)} pub.dev downloads/month</a>`
  );
if (extras.docker?.totalPulls)
  elsewhereBits.push(
    `<a href="https://hub.docker.com/u/bostrot" target="_blank" rel="noopener">${fmt(Math.floor(extras.docker.totalPulls / 1000))}k Docker Hub pulls</a>`
  );
const elsewhereLine = elsewhereBits.length
  ? `Also elsewhere: ${elsewhereBits.join(' · ')}`
  : '';

/* ---------- stats ---------- */

const statsHtml = `
  <div class="stat"><b>${fmt(github.totals.stars)}</b><span>Stars</span></div>
  <div class="stat"><b>${totalDownloadsK}</b><span>Downloads</span></div>
  <div class="stat"><b>${fmt(github.profile.followers)}</b><span>Followers</span></div>`;

/* ---------- SEO: JSON-LD structured data ---------- */

const SITE_URL = 'https://erictrenkel.com/';

const jsonld = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Person',
      '@id': `${SITE_URL}#person`,
      name: 'Eric Trenkel',
      jobTitle: 'Senior Software Engineer & IT Consultant',
      description:
        'Senior Software Engineer & IT Consultant focused on software architecture, system integration and technical leadership. Open source maintainer.',
      url: SITE_URL,
      image: `${SITE_URL}img/eric.jpg`,
      email: 'mailto:eric@bostrot.com',
      address: {
        '@type': 'PostalAddress',
        addressLocality: 'Cologne',
        addressCountry: 'DE',
      },
      alumniOf: {
        '@type': 'CollegeOrUniversity',
        name: 'FH Aachen University of Applied Sciences',
      },
      worksFor: { '@type': 'Organization', name: 'NEOZO' },
      knowsAbout: [
        'Software Architecture',
        'System Integration',
        'Java',
        'Kotlin',
        'Spring Boot',
        'Apache Kafka',
        'Dart',
        'Flutter',
        'TypeScript',
        'Rust',
        'CI/CD',
      ],
      sameAs: [
        'https://github.com/bostrot',
        'https://linkedin.com/in/erictrenkel',
        'https://stackoverflow.com/users/5237072/bostrot',
        'https://senpai.club',
        'https://wslmanager.com',
      ],
    },
    {
      '@type': 'WebSite',
      '@id': `${SITE_URL}#website`,
      url: SITE_URL,
      name: 'Eric Trenkel — Portfolio',
      author: { '@id': `${SITE_URL}#person` },
      inLanguage: 'en',
    },
    ...featured.projects.filter(onSite('erictrenkel')).map((p) => {
      const live = repoByName.get(p.repo);
      return {
        '@type': 'SoftwareSourceCode',
        name: p.title,
        description: p.blurb,
        codeRepository: live?.url ?? `https://github.com/bostrot/${p.repo}`,
        programmingLanguage: live?.language ?? undefined,
        author: { '@id': `${SITE_URL}#person` },
        ...(p.links[0] ? { url: p.links[0].url } : {}),
      };
    }),
  ],
};

const jsonldTag = `<script type="application/ld+json">${JSON.stringify(jsonld)}</script>`;

/* ---------- assemble ---------- */

const updated = new Date(github.fetchedAt).toISOString().slice(0, 10);
const totalStarsRounded = `${Math.floor(github.totals.stars / 100) * 100}`;

// Full years since the first own public repo (2016) — rendered as "10+ years".
const firstRepoYear = new Date(github.totals.firstRepoCreatedAt).getFullYear();
const yearsCoding = Math.floor(
  (Date.now() - new Date(github.totals.firstRepoCreatedAt)) /
    (365.25 * 24 * 3600 * 1000)
);

let html = await readFile(path.join(ROOT, 'templates', 'index.html'), 'utf8');
html = html
  .replaceAll('{{STATS}}', statsHtml)
  .replaceAll('{{FEATURED}}', featuredHtml)
  .replaceAll('{{REPOS}}', reposHtml)
  .replaceAll('{{AVATAR_URL}}', esc(github.profile.avatarUrl))
  .replaceAll('{{TOTAL_STARS}}', fmt(Number(totalStarsRounded)))
  .replaceAll('{{JSONLD}}', jsonldTag)
  .replaceAll('{{EXPERIENCE}}', experienceHtml)
  .replaceAll('{{WRITING}}', writingHtml)
  .replaceAll('{{ELSEWHERE}}', elsewhereLine)
  .replaceAll('{{TOTAL_DOWNLOADS}}', fmt(Math.floor(totalDownloads / 1000) * 1000))
  .replaceAll('{{UPDATED}}', updated)
  .replaceAll('{{YEARS_CODING}}', String(yearsCoding))
  .replaceAll('{{FIRST_REPO_YEAR}}', String(firstRepoYear))
  .replaceAll('{{YEAR}}', String(new Date().getFullYear()));

if (html.includes('{{')) {
  const leftover = html.match(/\{\{[A-Z_]+\}\}/g);
  throw new Error(`Unreplaced template placeholders: ${leftover?.join(', ')}`);
}

await mkdir(DIST, { recursive: true });
await cp(path.join(ROOT, 'static'), DIST, { recursive: true });
await writeFile(path.join(DIST, 'index.html'), html);

// CV page — printed to cv.pdf by the deploy workflow via headless Chrome.
let cvHtml = await readFile(path.join(ROOT, 'templates', 'cv.html'), 'utf8');
cvHtml = cvHtml
  .replaceAll('{{CV_EXPERIENCE}}', cvExperienceHtml)
  .replaceAll('{{DOCKER_PULLS}}', fmt(Math.floor((extras.docker?.totalPulls ?? 0) / 1000) * 1000))
  .replaceAll('{{TOTAL_DOWNLOADS}}', fmt(Math.floor(totalDownloads / 1000) * 1000))
  .replaceAll('{{TOTAL_STARS}}', fmt(Number(totalStarsRounded)))
  .replaceAll('{{YEARS_CODING}}', String(yearsCoding))
  .replaceAll('{{UPDATED}}', updated);
if (cvHtml.includes('{{')) {
  throw new Error(`Unreplaced CV placeholders: ${cvHtml.match(/\{\{[A-Z_]+\}\}/g)?.join(', ')}`);
}
await writeFile(path.join(DIST, 'cv.html'), cvHtml);

// Secondary pages (imprint, privacy) share the site shell; the nav logo is
// per-site ("et." vs "bostrot.").
const pageShell = await readFile(path.join(ROOT, 'templates', 'page.html'), 'utf8');
const renderPage = (content, titleFallback, logoText) => {
  const titleMatch = content.match(/<h1[^>]*>(.*?)<\/h1>/s);
  return pageShell
    .replaceAll('{{CONTENT}}', content)
    .replaceAll('{{TITLE}}', titleMatch ? titleMatch[1].replace(/<[^>]+>/g, '') : titleFallback)
    .replaceAll('{{LOGO_TEXT}}', logoText)
    .replaceAll('{{YEAR}}', String(new Date().getFullYear()));
};
const pageFiles = await readdir(path.join(ROOT, 'templates', 'pages'));
for (const file of pageFiles) {
  const content = await readFile(path.join(ROOT, 'templates', 'pages', file), 'utf8');
  await writeFile(path.join(DIST, file), renderPage(content, 'Eric Trenkel', 'et'));
}

// SEO plumbing: sitemap (index only — legal pages are noindex) and robots.txt.
const writeSeoFiles = async (dist, siteUrl) => {
  await writeFile(
    path.join(dist, 'sitemap.xml'),
    `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${siteUrl}</loc>
    <lastmod>${updated}</lastmod>
  </url>
</urlset>
`
  );
  await writeFile(
    path.join(dist, 'robots.txt'),
    `User-agent: *
Allow: /

Sitemap: ${siteUrl}sitemap.xml
`
  );
};
await writeSeoFiles(DIST, SITE_URL);

/* ================================================================
   Second site: bostrot.com — the company page. Same styles, fonts,
   data and legal pages; own template, favicon and structured data.
   Deployed by the bostrot.com repo's workflow from dist-bostrot/.
   ================================================================ */

const BOSTROT_URL = 'https://bostrot.com/';

const bostrotJsonld = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      '@id': `${BOSTROT_URL}#org`,
      name: 'Bostrot Inh. Eric Trenkel',
      alternateName: 'Bostrot',
      url: BOSTROT_URL,
      email: 'mailto:eric@bostrot.com',
      vatID: 'DE353552581',
      foundingDate: '2021',
      founder: {
        '@type': 'Person',
        name: 'Eric Trenkel',
        url: SITE_URL,
      },
      address: {
        '@type': 'PostalAddress',
        addressLocality: 'Pulheim',
        addressCountry: 'DE',
      },
      sameAs: ['https://github.com/bostrot', 'https://wslmanager.com', 'https://sennit.app'],
    },
    {
      '@type': 'SoftwareApplication',
      name: 'Sennit',
      description:
        'All your chats in one private inbox on your own Matrix server. Open source.',
      url: 'https://sennit.app',
      applicationCategory: 'CommunicationApplication',
      operatingSystem: 'Android, iOS, Windows, macOS, Linux',
      author: { '@id': `${BOSTROT_URL}#org` },
    },
    ...bostrotFeatured.map((p) => {
      const live = repoByName.get(p.repo);
      return {
        '@type': 'SoftwareApplication',
        name: p.title,
        description: p.blurb,
        url: p.links[0]?.url ?? live?.url ?? `https://github.com/bostrot/${p.repo}`,
        applicationCategory: 'DeveloperApplication',
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'EUR' },
        author: { '@id': `${BOSTROT_URL}#org` },
      };
    }),
  ],
};

let bostrotHtml = await readFile(
  path.join(ROOT, 'templates', 'bostrot.html'),
  'utf8'
);
const bostrotStatsHtml = `
  <div class="stat"><b>${totalDownloadsK}</b><span>Downloads</span></div>
  <div class="stat"><b>${fmt(github.totals.stars)}</b><span>Stars</span></div>
  <div class="stat"><b>${fmt(Math.floor((extras.docker?.totalPulls ?? 0) / 1000))}k</b><span>Docker pulls</span></div>`;
bostrotHtml = bostrotHtml
  .replaceAll('{{JSONLD}}', `<script type="application/ld+json">${JSON.stringify(bostrotJsonld)}</script>`)
  .replaceAll('{{STATS}}', bostrotStatsHtml)
  .replaceAll('{{TOTAL_DOWNLOADS}}', fmt(Math.floor(totalDownloads / 1000) * 1000))
  .replaceAll('{{FEATURED}}', bostrotFeaturedHtml)
  .replaceAll('{{TOTAL_STARS}}', fmt(Number(totalStarsRounded)))
  .replaceAll('{{UPDATED}}', updated)
  .replaceAll('{{YEAR}}', String(new Date().getFullYear()));

if (bostrotHtml.includes('{{')) {
  const leftover = bostrotHtml.match(/\{\{[A-Z_]+\}\}/g);
  throw new Error(`Unreplaced bostrot placeholders: ${leftover?.join(', ')}`);
}

await rm(DIST_BOSTROT, { recursive: true, force: true });
await mkdir(DIST_BOSTROT, { recursive: true });
await cp(path.join(ROOT, 'static'), DIST_BOSTROT, { recursive: true });
await rename(
  path.join(DIST_BOSTROT, 'favicon-bostrot.svg'),
  path.join(DIST_BOSTROT, 'favicon.svg')
);
await rm(path.join(DIST, 'favicon-bostrot.svg'), { force: true });
await writeFile(path.join(DIST_BOSTROT, 'index.html'), bostrotHtml);

// The legal pages apply to both domains (same operator) — bostrot-branded shell.
for (const file of pageFiles) {
  const content = await readFile(path.join(ROOT, 'templates', 'pages', file), 'utf8');
  await writeFile(path.join(DIST_BOSTROT, file), renderPage(content, 'Bostrot', 'bostrot'));
}
await writeSeoFiles(DIST_BOSTROT, BOSTROT_URL);
// bostrot.com is published branch-based (gh-pages): the custom domain lives in
// a CNAME file there, and .nojekyll disables Jekyll processing.
await writeFile(path.join(DIST_BOSTROT, 'CNAME'), 'bostrot.com\n');
await writeFile(path.join(DIST_BOSTROT, '.nojekyll'), '');
// Bluesky verifies the @bostrot.com handle over HTTPS; this is the account's DID.
await mkdir(path.join(DIST_BOSTROT, '.well-known'), { recursive: true });
await writeFile(
  path.join(DIST_BOSTROT, '.well-known', 'atproto-did'),
  'did:plc:pkvadsubxjsgolhh4memtdkh\n'
);

/* ---------- cache busting ----------
   Cloudflare and browsers cache style.css/main.js for hours, so a new page
   could pair with stale assets. Append a content hash to every local
   stylesheet and script reference in the rendered pages. */

const assetVersion = async (dist, ref, cache) => {
  if (!cache.has(ref)) {
    const body = await readFile(path.join(dist, ref));
    cache.set(ref, createHash('sha256').update(body).digest('hex').slice(0, 10));
  }
  return cache.get(ref);
};

for (const dist of [DIST, DIST_BOSTROT]) {
  const cache = new Map();
  const pages = (await readdir(dist)).filter((f) => f.endsWith('.html'));
  for (const page of pages) {
    const file = path.join(dist, page);
    const html = await readFile(file, 'utf8');
    const refs = [...html.matchAll(/(?:href|src)="([^":?#]+\.(?:css|js))"/g)].map((m) => m[1]);
    let out = html;
    for (const ref of new Set(refs)) {
      const v = await assetVersion(dist, ref, cache);
      out = out.replaceAll(`"${ref}"`, `"${ref}?v=${v}"`);
    }
    if (out !== html) await writeFile(file, out);
  }
}

console.log(
  `Built dist/: ${featured.projects.filter(onSite('erictrenkel')).length} featured, ${gridRepos.length} grid repos, data from ${updated}.`
);
console.log(`Built dist-bostrot/: company page with ${bostrotFeatured.length + 1} products.`);
