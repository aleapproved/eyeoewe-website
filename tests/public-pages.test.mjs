import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { resolve } from 'node:path';
import { brotliDecompressSync } from 'node:zlib';

const read = (relativePath) => readFileSync(resolve(process.cwd(), relativePath), 'utf8');
const exists = (relativePath) => existsSync(resolve(process.cwd(), relativePath));
const root = read('public/index.html');
const body = root.slice(root.indexOf('<body>'), root.indexOf('</body>'));
const bodyText = body.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const styles = read('public/styles.css');
const home = read('public/home.css');
const theme = read('public/theme.js');
const installUrl = 'https://play.google.com/apps/internaltest/4701549140080017667';
const redirects = read('public/_redirects');
const headers = read('public/_headers');
const assetLinksText = read('public/.well-known/assetlinks.json');
const assetLinks = JSON.parse(assetLinksText);
const workflow = read('.github/workflows/ci.yml');
const readme = read('README.md');
const agents = read('AGENTS.md');
const product = read('PRODUCT.md');
const architecture = read('ARCHITECTURE.md');
const contributing = read('CONTRIBUTING.md');
const release = read('RELEASE.md');
const pullRequestTemplate = read('.github/pull_request_template.md');
const gitignore = read('.gitignore');
const playAppSigningSha256 =
  '56:57:AA:0C:8D:0C:2E:48:07:4B:AF:AB:99:14:9D:2B:87:59:4D:53:19:09:A2:C4:BB:3E:4A:1E:70:37:7A:BA';

function redirectSourceMatches(source, path) {
  const pattern = source
    .split('*')
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('.*');
  return new RegExp(`^${pattern}$`).test(path);
}

const redirectSources = redirects
  .split(/\r?\n/)
  .map((line) => line.trim())
  .filter((line) => line.length > 0 && !line.startsWith('#'))
  .map((line) => line.split(/\s+/)[0]);

test('publishes the short branded homepage with the approved copy only', () => {
  assert.match(root, /<!doctype html>/);
  assert.match(root, /<title>Eye O Ewe — Split bills with friends, privately\.<\/title>/);
  assert.match(bodyText, /Split bills with friends, privately\./);
  assert.match(
    bodyText,
    /End-to-end encrypted\. Only your group can see your expenses\. Free to start\. Ad-free forever\. Unlimited expenses in one group\. Go Pro for more\./,
  );
  assert.doesNotMatch(bodyText, /Your expenses are encrypted, so only/);
  assert.match(root, /<h1\b[^>]*>Split bills with friends, privately\.<\/h1>\s*<\/section>\s*<section class="point"[^>]*>\s*<h2[^>]*>End-to-end encrypted\.<\/h2>/);
  assert.match(root, /content="Split bills with friends, privately\. Only your group can see your expenses\."/);
  assert.ok(root.indexOf('Free to start. Ad-free forever.') < root.indexOf('google-play-badge.png'));
  assert.doesNotMatch(bodyText, /Most apps can see|no limit on how many/);
  assert.doesNotMatch(bodyText, /Invite-only|Install from Google Play|Simple\. Free\. Encrypted\.|Shared expenses/);
  assert.match(root, /<img class="brand-mark" src="\/app-icon\.webp\?v=[0-9a-f]{8}"[^>]+width="44"[^>]+height="44"/);
  assert.match(root, /<link rel="icon" type="image\/png" sizes="64x64" href="\/favicon\.png\?v=[0-9a-f]{8}"/);
  assert.match(root, /og:image.*social-preview\.jpg/);
  assert.match(root, /twitter:image.*social-preview\.jpg/);
  assert.doesNotMatch(root, /<nav\b|<form\b|<input\b|<ul\b|<ol\b/);
  assert.doesNotMatch(root, /(?<!Ad-)Free forever|feature grid|testimonial/i);
  for (const file of ['app-icon.png', 'app-icon.webp', 'social-preview.jpg', 'favicon.png', 'styles.css', 'home.css', 'theme.js', 'google-play-badge.png']) {
    assert.ok(exists(`public/${file}`), `missing ${file}`);
  }
  assert.ok(!exists('public/eyeoewe-logo.png'));
  assert.doesNotMatch(redirects, /eyeoewe\/v1/);
  assert.ok(!exists('public/eyeoewe'));
});

test('links the Google Play badge to the install link, with the content in order', () => {
  assert.match(
    root,
    new RegExp(`<a href="${installUrl}"><img src="/google-play-badge\\.png\\?v=[0-9a-f]{8}" alt="Get it on Google Play" width="646" height="250" /></a>`),
  );
  // Google's artwork, unaltered: any change to the file must be deliberate.
  assert.equal(
    createHash('sha256').update(readFileSync(resolve(process.cwd(), 'public/google-play-badge.png'))).digest('hex'),
    'f72611e2df8e88204009fd896d05d5e8e83c77009c63943bbffa169559934849',
  );
  const order = ['hero-title', 'free-title', 'google-play-badge.png', 'class="screens"', 'class="touch"'].map((marker) => root.indexOf(marker));
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  assert.ok(!order.includes(-1));
});

test('keeps the two screenshots side by side at every width', () => {
  assert.match(home, /\.screens \{\n  display: grid;\n  grid-template-columns: repeat\(2, minmax\(0, 17rem\)\);/);
  assert.doesNotMatch(home, /max-width: 600px/);
  assert.doesNotMatch(product, /stacked/);
});

test('shows the real app screens for the theme in force, with one alt text at a time', () => {
  const images = root.match(/<img class="shot-img[^>]*>/g) ?? [];
  assert.equal(images.length, 4);
  const group = 'alt="A group in Eye O Ewe, with its balance and recent expenses"';
  const expense = 'alt="Adding an expense in Eye O Ewe"';
  const expected = [
    ['shot-light', 'group-page-light.webp', group],
    ['shot-dark', 'group-page-dark.webp', group],
    ['shot-light', 'expense-light.webp', expense],
    ['shot-dark', 'expense-dark.webp', expense],
  ];
  expected.forEach(([theme, file, alt], i) => {
    assert.match(images[i], new RegExp(`class="shot-img ${theme}" loading="lazy" src="/${file}\\?v=[0-9a-f]{8}" width="816" height="1766" ${alt}`));
    assert.ok(exists(`public/${file}`), file);
  });
  assert.doesNotMatch(root, /placeholder/i);
  assert.match(home, /\.shot-img \{[^}]*border-radius: 1rem;[^}]*box-shadow:/);
  // The image not in force is display: none, so a screen reader meets one alt text per pair.
  assert.match(home, /\.shot-dark \{\n  display: none;/);
  assert.match(home, /:root:not\(\[data-theme="light"\]\) \.shot-light \{\n    display: none;/);
  assert.match(home, /:root\[data-theme="dark"\] \.shot-light \{\n  display: none;/);
  assert.match(root, /<p class="touch">Get in touch at <a href="mailto:hello@eyeoewe\.app">hello@eyeoewe\.app<\/a><\/p>/);
  assert.match(root, /<\/main>\s*<footer class="site-footer">[\s\S]*<\/footer>\s*<\/div>/);
  assert.match(root, /<p class="footer-links"><a href="\/privacy\/">Privacy<\/a> · <a href="\/support\/">Support<\/a><\/p>/);
  assert.doesNotMatch(root, /touch-title/);
});

test('keeps the dark palette identical in both blocks, the browser-bar colours and the early theme script', () => {
  const block = (selector) => styles.slice(styles.indexOf(selector)).match(/\{([^}]*)\}/)[1].replace(/\s+/g, ' ').trim();
  assert.equal(block(':root:not([data-theme="light"]) {'), block(':root[data-theme="dark"] {'));
  assert.match(root, /<meta name="theme-color" content="#FAF8F6" media="\(prefers-color-scheme: light\)" \/>/);
  assert.match(root, /<meta name="theme-color" content="#0D1925" media="\(prefers-color-scheme: dark\)" \/>/);
  const head = root.slice(root.indexOf('<head>'), root.indexOf('</head>'));
  assert.match(head, /<script src="\/theme\.js\?v=[0-9a-f]{8}"><\/script>/);
});

test('follows the phone theme with a toggle that remembers the choice, from a same-origin script', () => {
  assert.match(root, /<meta name="color-scheme" content="light dark" \/>/);
  assert.deepEqual(root.match(/<script\b[^>]*>/g).map((tag) => tag.replace(/\?v=[0-9a-f]{8}/, '')), ['<script src="/theme.js">']);
  assert.match(root, /<button class="theme-toggle" id="theme-toggle" type="button"[^>]* hidden>/);
  assert.match(styles, /@media \(prefers-color-scheme: dark\) \{\n  :root:not\(\[data-theme="light"\]\)/);
  for (const dark of ['#0D1925', '#14222F', '#E8EEF5', '#A2B2C2']) assert.ok(styles.includes(dark), dark);
  assert.match(root, /<meta name="color-scheme" content="light dark" \/>/);
  assert.match(join, /<meta name="color-scheme" content="light dark" \/>/);
  assert.match(join, /<script src="\/theme\.js\?v=[0-9a-f]{8}"><\/script>/);
  assert.match(join, /<button class="theme-toggle" id="theme-toggle" type="button"[^>]* hidden>/);
  // Without the script the toggle stays hidden: its display must not override the hidden attribute.
  assert.match(styles, /\[hidden\] \{\n  display: none !important;\n\}/);
  assert.doesNotMatch(root + join + styles + home, /color-scheme" content="light"/);
  assert.match(theme, /localStorage\.getItem/);
  assert.match(theme, /localStorage\.setItem/);
  assert.equal((theme.match(/\btry\b/g) ?? []).length, 2);
  assert.doesNotMatch(theme, /fetch|XMLHttpRequest|sendBeacon|WebSocket|document\.cookie/);
});

test('publishes the exact Play App Signing Digital Asset Links statement', () => {
  assert.ok(exists('public/.well-known/assetlinks.json'));
  assert.doesNotMatch(assetLinksText, /<html\b|Invite-only for now/i);
  assert.ok(Array.isArray(assetLinks));
  assert.equal(assetLinks.length, 1);
  assert.deepEqual(assetLinks[0], {
    relation: ['delegate_permission/common.handle_all_urls'],
    target: {
      namespace: 'android_app',
      package_name: 'app.eyeoewe',
      sha256_cert_fingerprints: [playAppSigningSha256],
    },
  });
  assert.match(playAppSigningSha256, /^(?:[0-9A-F]{2}:){31}[0-9A-F]{2}$/);
});

test('keeps the Asset Links route outside configured redirects', () => {
  assert.equal(
    redirectSources.some((source) =>
      redirectSourceMatches(source, '/.well-known/assetlinks.json'),
    ),
    false,
  );
  // The invitation rewrite is the only rule: the public pages are served as themselves.
  assert.deepEqual(redirectSources, ['/join/*']);
  assert.match(headers, /^\/\*$/m);
  assert.match(headers, /^\/\.well-known\/assetlinks\.json$/m);
  assert.match(headers, /Content-Type: application\/json/);
});

const publicPages = ['privacy', 'support', 'delete-account'].map((slug) => [slug, read(`public/${slug}/index.html`)]);
const pageText = (html) => html.slice(html.indexOf('<body>'), html.indexOf('</body>')).replace(/<\/?(?:strong|a)\b[^>]*>/g, '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

test('serves the privacy, support and delete-account pages with the site header, theme and footer only', () => {
  for (const [slug, html] of publicPages) {
    assert.match(html, /<html lang="en-GB">/, slug);
    assert.match(html, new RegExp(`<link rel="canonical" href="https://eyeoewe\\.app/${slug}/" />`), slug);
    assert.doesNotMatch(html, /noindex/, slug);
    assert.match(html, /<meta name="color-scheme" content="light dark" \/>/, slug);
    assert.deepEqual(html.match(/<script\b[^>]*>/g).map((tag) => tag.replace(/\?v=[0-9a-f]{8}/, '')), ['<script src="/theme.js">'], slug);
    assert.deepEqual(
      html.match(/<link rel="stylesheet"[^>]*>/g).map((tag) => tag.replace(/\?v=[0-9a-f]{8}/, '')),
      ['<link rel="stylesheet" href="/styles.css" />', '<link rel="stylesheet" href="/legal.css" />'],
      slug,
    );
    assert.match(html, /<button class="theme-toggle" id="theme-toggle" type="button"[^>]* hidden>/, slug);
    assert.match(html, /<p class="touch">Get in touch at <a href="mailto:hello@eyeoewe\.app">hello@eyeoewe\.app<\/a><\/p>/, slug);
    assert.match(html, /<p class="footer-links"><a href="\/privacy\/"[^>]*>Privacy<\/a> · <a href="\/support\/"[^>]*>Support<\/a><\/p>/, slug);
    assert.doesNotMatch(html, /<form\b|<input\b|<iframe\b/, slug);
    // The header, main content and footer are separate landmarks.
    assert.match(html, /<div class="site-shell">\s*<header class="site-header">[\s\S]*<\/header>\s*<main\b[\s\S]*<\/main>\s*<footer class="site-footer">[\s\S]*<\/footer>\s*<\/div>/, slug);
    // Nothing loads from another site; the only link away is the ICO's complaints page.
    assert.doesNotMatch(html.replace(/<link rel="canonical"[^>]*>/, ''), /(?:src|<link[^>]+href)="(?:https?:)?\/\//, slug);
    const outside = [...html.matchAll(/<a [^>]*href="(https?:[^"]+)"/g)].map((match) => match[1]);
    assert.deepEqual(outside, slug === 'privacy' ? ['https://ico.org.uk/make-a-complaint/'] : [], slug);
  }
  const [privacy, support, deletion] = publicPages.map(([, html]) => html);
  assert.match(privacy, /<h1 id="page-title">Privacy Policy<\/h1>/);
  assert.match(privacy, /Last updated: \d{1,2} [A-Z][a-z]+ \d{4}/);
  assert.match(pageText(privacy), /run by Alessandro Gillies \(trading as aleapproved\) in the United Kingdom/);
  assert.doesNotMatch(pageText(privacy), /Before Eye O Ewe can sell Pro|backed up every day/);
  assert.doesNotMatch(pageText(deletion), /daily backups/);
  assert.match(privacy, /href="mailto:privacy@eyeoewe\.app"/);
  assert.match(pageText(privacy), /for people aged 18 and over/);
  assert.match(privacy, /href="\/delete-account\/"/);
  assert.match(support, /href="mailto:hello@eyeoewe\.app"/);
  assert.match(support, /href="\/delete-account\/"/);
  assert.match(support, /href="\/privacy\/"/);
  // Google Play: the deletion page names the app and the developer, gives the steps, and a way without the app.
  assert.match(deletion, /<h1 id="page-title">Delete your Eye&nbsp;O&nbsp;Ewe account<\/h1>/);
  assert.match(pageText(deletion), /Eye O Ewe is made by aleapproved\./);
  assert.match(pageText(deletion), /Tap Permanently delete account\./);
  // On-screen labels are bold, the same way on every page.
  for (const label of ['Get in touch', 'Attach diagnostic report', 'Open email app', 'Forgot password?']) assert.ok(support.includes(`<strong>${label}</strong>`), label);
  for (const label of ['Delete account', 'Permanently delete account']) assert.ok(deletion.includes(`<strong>${label}</strong>`), label);
  assert.match(read('public/join/index.html'), /<div class="site-shell">\s*<header class="site-header">[\s\S]*<\/header>\s*<main>[\s\S]*<\/main>\s*<\/div>/);
  assert.match(deletion, /href="mailto:privacy@eyeoewe\.app"/);
  assert.match(pageText(deletion), /What’s deleted.*What’s kept/);
  assert.match(deletion, /href="\/privacy\/"/);
  assert.match(read('public/legal.css'), /\.legal \{/);
});

const join = read('public/join/index.html');
const joinBody = join.slice(join.indexOf('<body>'), join.indexOf('</body>'));
const joinText = joinBody.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

test('serves one install page for every invitation link, rewritten not redirected', () => {
  // Pages canonicalises /join/index.html to /join/ with a 308, so the rewrite must target /join/.
  assert.match(redirects, /^\/join\/\* \/join\/ 200$/m);
  assert.equal(
    redirectSources.some((source) => redirectSourceMatches(source, '/.well-known/assetlinks.json')),
    false,
  );
  assert.match(joinText, /You’ve been invited to a group on Eye&nbsp;O&nbsp;Ewe/);
  assert.match(joinBody, /class="brand-mark" src="\/app-icon\.webp\?v=[0-9a-f]{8}"/);
});

test('says what to do on every platform, and shows the Join button only when the page script says so', () => {
  // Without the script, the page shows just the install line.
  assert.match(
    joinBody,
    /<p class="join-action" id="join-action" hidden>\s*<a class="button button-block" id="join-button">Join the group<\/a>\s*<\/p>/,
  );
  assert.doesNotMatch(joinBody, /id="join-button"[^>]*href=/);
  assert.match(
    joinBody,
    new RegExp(
      `<p class="note" id="note-join" hidden>Don’t have the app yet\\? <a id="install-join" href="${installUrl}">Install Eye&nbsp;O&nbsp;Ewe</a>, then come back to this page and tap <strong>Join the group</strong>\\.</p>`,
    ),
  );
  assert.match(
    joinBody,
    new RegExp(
      `<p class="note" id="note-install"><a id="install" href="${installUrl}">Install Eye&nbsp;O&nbsp;Ewe</a>, then tap your invitation link again\\.</p>`,
    ),
  );
  assert.match(
    joinBody,
    new RegExp(
      `<p class="note" id="note-webview" hidden>To join, open this page in your browser\\. Don’t have the app yet\\? <a id="install-webview" href="${installUrl}">Install Eye&nbsp;O&nbsp;Ewe</a> first\\.</p>`,
    ),
  );
  assert.match(joinBody, /<p class="note" id="note-no-app" hidden>Eye&nbsp;O&nbsp;Ewe isn’t on iPhone yet\.<\/p>/);
  assert.match(joinBody, /<p class="note" id="note-computer" hidden>Open this invitation on your phone\.<\/p>/);
  assert.match(styles, /\[hidden\] \{\n  display: none !important;\n\}/);
  assert.ok(exists('public/open-invitation.js'));
});

test('links the homepage and the join page only to the Play internal testing opt-in', () => {
  const external = (page) => (page.match(/href="https?:[^"]*"/g) ?? []).filter((link) => !link.includes('eyeoewe.app'));
  assert.deepEqual(external(root), [`href="${installUrl}"`]);
  assert.deepEqual(external(join), [installUrl, installUrl, installUrl].map((url) => `href="${url}"`));
});

test('keeps the invitation secret on the join page only', () => {
  // Both scripts are same-origin; tests/open-invitation.test.mjs pins that the invitation script sends nothing.
  assert.deepEqual(join.match(/<script\b[^>]*>/g).map((tag) => tag.replace(/\?v=[0-9a-f]{8}/, '')), ['<script src="/theme.js">', '<script src="/open-invitation.js">']);
  assert.match(join, /<script src="\/open-invitation\.js\?v=[0-9a-f]{8}"><\/script>/);
  assert.doesNotMatch(join, /<form\b|<iframe\b|<img[^>]+src="https?:|<link[^>]+href="https?:/i);
  assert.doesNotMatch(join, /location|referrer|canonical|og:url|analytics/i);
  assert.match(headers, /^\/\*\n(?:  .+\n)*  Referrer-Policy: no-referrer$/m);
  assert.doesNotMatch(headers, /Referrer-Policy: (?!no-referrer$)/m);
});

test('uses the mobile app visual language with responsive, accessible styling', () => {
  for (const color of [
    '#FAF8F6',
    '#FDFCFB',
    '#072240',
    '#5A6674',
    '#87919B',
    '#EDEBEA',
    '#D3D0CD',
    '#E7B43A',
  ]) {
    assert.match(styles, new RegExp(color));
  }
  assert.doesNotMatch(styles + home, /Georgia|Times New Roman|--display/);
  assert.match(styles, /\.brand:focus-visible/);
  assert.match(styles, /@media \(max-width: 820px\)/);
  assert.match(styles, /@media \(max-width: 420px\)/);
  assert.match(styles, /@media \(prefers-reduced-motion: reduce\)/);
  assert.doesNotMatch(styles, /\.hero-visual/);
  assert.doesNotMatch(styles, /\.status-dot/);
});

// The characters a woff2 font can draw: its cmap table (never transformed in woff2).
function woff2Characters(file) {
  const buf = readFileSync(resolve(process.cwd(), file));
  assert.equal(buf.toString('latin1', 0, 4), 'wOF2');
  const numTables = buf.readUInt16BE(12);
  const compressedSize = buf.readUInt32BE(20);
  let pos = 48;
  const readBase128 = () => {
    let value = 0;
    for (let i = 0; i < 5; i++) {
      const byte = buf[pos++];
      value = value * 128 + (byte & 0x7f);
      if (!(byte & 0x80)) return value;
    }
    throw new Error('bad UIntBase128');
  };
  const tables = [];
  for (let i = 0; i < numTables; i++) {
    const flags = buf[pos++];
    const index = flags & 0x3f;
    const version = flags >> 6;
    let tag;
    if (index === 63) {
      tag = buf.toString('latin1', pos, pos + 4);
      pos += 4;
    } else {
      tag = WOFF2_TAGS[index];
    }
    const length = readBase128();
    const transformed = tag === 'glyf' || tag === 'loca' ? version === 0 : version !== 0;
    tables.push({ tag, size: transformed ? readBase128() : length });
  }
  const data = brotliDecompressSync(buf.subarray(pos, pos + compressedSize));
  let offset = 0;
  let cmap;
  for (const table of tables) {
    if (table.tag === 'cmap') cmap = data.subarray(offset, offset + table.size);
    offset += table.size;
  }
  assert.ok(cmap, 'no cmap table in ' + file);
  const characters = new Set();
  const subtables = cmap.readUInt16BE(2);
  for (let i = 0; i < subtables; i++) {
    const sub = cmap.readUInt32BE(4 + i * 8 + 4);
    const format = cmap.readUInt16BE(sub);
    if (format === 4) {
      const segments = cmap.readUInt16BE(sub + 6) / 2;
      const ends = sub + 14;
      const starts = ends + segments * 2 + 2;
      const deltas = starts + segments * 2;
      const rangeOffsets = deltas + segments * 2;
      for (let seg = 0; seg < segments; seg++) {
        const start = cmap.readUInt16BE(starts + seg * 2);
        const end = cmap.readUInt16BE(ends + seg * 2);
        const delta = cmap.readUInt16BE(deltas + seg * 2);
        const rangeOffset = cmap.readUInt16BE(rangeOffsets + seg * 2);
        for (let code = start; code <= end && code < 0xffff; code++) {
          const glyph = rangeOffset
            ? cmap.readUInt16BE(rangeOffsets + seg * 2 + rangeOffset + (code - start) * 2)
            : code + delta;
          if (rangeOffset ? glyph !== 0 : (glyph & 0xffff) !== 0) characters.add(String.fromCodePoint(code));
        }
      }
    } else if (format === 12) {
      const groups = cmap.readUInt32BE(sub + 12);
      for (let g = 0; g < groups; g++) {
        const start = cmap.readUInt32BE(sub + 16 + g * 12);
        const end = cmap.readUInt32BE(sub + 20 + g * 12);
        for (let code = start; code <= end; code++) characters.add(String.fromCodePoint(code));
      }
    }
  }
  return characters;
}
const WOFF2_TAGS = ['cmap', 'head', 'hhea', 'hmtx', 'maxp', 'name', 'OS/2', 'post', 'cvt ', 'fpgm', 'glyf', 'loca', 'prep', 'CFF ', 'VORG', 'EBDT', 'EBLC', 'gasp', 'hdmx', 'kern', 'LTSH', 'PCLT', 'VDMX', 'vhea', 'vmtx', 'BASE', 'GDEF', 'GPOS', 'GSUB', 'EBSC', 'JSTF', 'MATH', 'CBDT', 'CBLC', 'COLR', 'CPAL', 'SVG ', 'sbix', 'acnt', 'avar', 'bdat', 'bloc', 'bsln', 'cvar', 'fdsc', 'feat', 'fmtx', 'fvar', 'gvar', 'hsty', 'just', 'lcar', 'mort', 'morx', 'opbd', 'prop', 'trak', 'Zapf', 'Silf', 'Glat', 'Gloc', 'Feat', 'Sill'];

const decodeEntities = (text) =>
  text
    .replace(/&nbsp;/g, '\u00a0')
    .replace(/&amp;/g, '&')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));
const visibleText = (html) =>
  decodeEntities(
    html
      .slice(html.indexOf('<body>'), html.indexOf('</body>'))
      .replace(/<(script|style)\b[\s\S]*?<\/\1>/g, '')
      .replace(/<[^>]*>/g, ' '),
  );
const missingFrom = (characters, text) => [...new Set(text)].filter((c) => !/[\n\r\t]/.test(c) && !characters.has(c));

test('the Roboto and Noto Serif subsets cover every character the pages and scripts show', () => {
  const roboto = woff2Characters('public/fonts/Roboto-400Regular.woff2');
  const pages = [root, read('public/join/index.html'), ...publicPages.map(([, html]) => html)];
  let text = pages.map(visibleText).join('');
  for (const script of ['public/theme.js', 'public/open-invitation.js']) {
    for (const literal of read(script).matchAll(/'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g)) {
      text += literal[1] ?? literal[2] ?? literal[3];
    }
  }
  assert.ok(text.includes('’') && text.includes('\u00a0'));
  assert.deepEqual(missingFrom(roboto, text), []);
  const serif = woff2Characters('public/fonts/NotoSerif-400Regular.woff2');
  const wordmark = pages.map((html) => decodeEntities(html.match(/<span>(Eye&nbsp;O&nbsp;Ewe)<\/span>/)[1])).join('');
  assert.deepEqual(missingFrom(serif, wordmark), []);
});

test('self-hosts small Roboto and Noto Serif fonts with their licences', () => {
  const fonts = [
    ['Roboto-400Regular.woff2', 40000],
    ['Roboto-600SemiBold.woff2', 40000],
    ['Roboto-700Bold.woff2', 40000],
    ['NotoSerif-400Regular.woff2', 10000],
  ];
  let total = 0;
  for (const [name, ceiling] of fonts) {
    const file = resolve(process.cwd(), 'public/fonts', name);
    assert.ok(existsSync(file), name + ' is missing');
    const bytes = readFileSync(file);
    assert.equal(bytes.subarray(0, 4).toString('latin1'), 'wOF2');
    assert.ok(bytes.length < ceiling, name + ' is too big: ' + bytes.length);
    total += bytes.length;
    assert.ok(styles.includes('url("/fonts/' + name + '?v='), name + ' is not in @font-face');
  }
  assert.ok(total < 120000);
  assert.equal(styles.match(/font-display: swap;/g).length, fonts.length);
  assert.match(styles, /font-family:\s*"Roboto", -apple-system/);
  assert.match(styles, /\.brand span \{[^}]*"Noto Serif"/);
  assert.ok(exists('public/fonts/OFL-Roboto.txt'));
  assert.ok(exists('public/fonts/OFL-NotoSerif.txt'));
  assert.match(read('public/fonts/OFL-Roboto.txt'), /SIL OPEN FONT LICENSE/);
  assert.match(read('public/fonts/OFL-NotoSerif.txt'), /SIL OPEN FONT LICENSE/);
});

test('the visible name Eye O Ewe never breaks across lines', () => {
  for (const html of [root, read('public/join/index.html'), ...publicPages.map(([, html]) => html)]) {
    const visible = html
      .slice(html.indexOf('<body>'), html.indexOf('</body>'))
      .replace(/<(script|style)\b[\s\S]*?<\/\1>/g, '')
      .replace(/<[^>]*>/g, ' ');
    assert.ok(visible.includes('Eye&nbsp;O&nbsp;Ewe'));
    assert.doesNotMatch(visible, /Eye\s+O\s+Ewe/);
    assert.doesNotMatch(visible, /Eye&nbsp;O (?:&nbsp;)?Ewe|Eye O&nbsp;Ewe/);
  }
});

test('turns off the browser tap highlight and gives pressed states of its own', () => {
  assert.match(styles, /\* \{[^}]*-webkit-tap-highlight-color: transparent;/);
  assert.match(styles, /\.theme-toggle:active \{[^}]*background: var\(--line\)/);
  assert.match(styles, /a:active \{[^}]*opacity/);
});

test('the toggle icon shows the current mode: sun in light, moon in dark', () => {
  assert.match(styles, /:root \{\s*--toggle-moon: none;\s*--toggle-sun: block;\s*\}/);
  assert.match(styles, /:root:not\(\[data-theme="light"\]\) \{[^}]*--toggle-moon: block;\s*--toggle-sun: none;/);
  assert.match(styles, /:root\[data-theme="dark"\] \{[^}]*--toggle-moon: block;\s*--toggle-sun: none;/);
  assert.doesNotMatch(styles, /:root\[data-theme="light"\] \{[^}]*--toggle/);
});

test('headings wrap into even lines', () => {
  assert.match(styles, /h1,\s*h2 \{[^}]*text-wrap: balance/);
});

test('serves restrictive headers compatible with this static page', () => {
  assert.match(headers, /Content-Security-Policy:/);
  for (const directive of [
    "default-src 'self'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
    "form-action 'none'",
    "img-src 'self'",
    "style-src 'self'",
    "script-src 'self'",
    "connect-src 'none'",
    "font-src 'self'",
    "object-src 'none'",
    "media-src 'none'",
  ]) {
    assert.ok(headers.includes(directive), "missing header directive: " + directive);
  }
  assert.doesNotMatch(headers, /unsafe-inline|unsafe-eval|https?:\/\//);
  // One policy for the whole site: same-origin scripts only (the theme and invitation scripts).
  const csp = [...headers.matchAll(/^  Content-Security-Policy: (.+)$/gm)].map((match) => match[1]);
  assert.equal(csp.length, 1);
  assert.ok(csp[0].includes("script-src 'self'"));
  assert.doesNotMatch(headers, /\/join\/\*|^  ! /m);
  assert.match(headers, /Permissions-Policy:/);
  assert.match(headers, /Referrer-Policy: no-referrer/);
  assert.match(headers, /X-Content-Type-Options: nosniff/);
  assert.match(headers, /X-Frame-Options: DENY/);
});

test('defines the minimal PR and main CI workflow', () => {
  assert.match(workflow, /^name: CI$/m);
  assert.match(workflow, /pull_request:[\s\S]*branches:[\s\S]*- main/);
  assert.match(workflow, /push:[\s\S]*branches:[\s\S]*- main/);
  assert.match(workflow, /permissions:\s*\n\s+contents: read/);
  assert.match(workflow, /node-version: 20/);
  assert.match(workflow, /run: npm ci/);
  assert.match(workflow, /run: npm test/);
  assert.match(workflow, /run: node --check scripts\/deploy-public-pages\.mjs/);
  assert.match(workflow, /name: Test website/);
});

test('defines the durable website documentation model and product boundary', () => {
  for (const document of [
    'README.md',
    'PRODUCT.md',
    'ARCHITECTURE.md',
    'CONTRIBUTING.md',
    'RELEASE.md',
    'AGENTS.md',
    '.github/pull_request_template.md',
  ]) {
    assert.ok(exists(document), `missing workflow document: ${document}`);
  }
  assert.match(readme, /\[PRODUCT\.md\]\(PRODUCT\.md\)/);
  assert.match(readme, /\[ARCHITECTURE\.md\]\(ARCHITECTURE\.md\)/);
  assert.match(readme, /\[CONTRIBUTING\.md\]\(CONTRIBUTING\.md\)/);
  assert.match(readme, /\[RELEASE\.md\]\(RELEASE\.md\)/);
  for (const copy of [
    'Eye O Ewe',
    'Split bills with friends, privately\\.',
    'Free to start\\. Ad-free forever\\.',
  ]) {
    assert.match(product, new RegExp(copy));
  }
  assert.match(product, /no navigation/);
  assert.match(product, /signup, feature lists, icon rows, stock photos,\s+testimonials/);
  assert.match(product, /analytics or\s+tracking/);
  assert.match(architecture, /static website/);
  assert.match(architecture, /All deployable source lives under\s+`public\/`/);
  assert.match(architecture, /no framework or application build system/);
  assert.match(architecture, /no backend, account data, or tracking, and no runtime\s+application code beyond page scripts/);
});

test('documents the fetched origin/main task-base and reconciliation rule', () => {
  assert.match(contributing, /git fetch origin/);
  assert.match(contributing, /git rev-parse --verify refs\/remotes\/origin\/main/);
  assert.match(contributing, /git worktree add -b codex\/\<short-slug\>/);
  assert.match(contributing, /Never start from local `main`/);
  assert.match(contributing, /If the fetch or\s+the `origin\/main` resolution fails, stop/);
  assert.match(contributing, /rebase an unpublished branch onto the new `origin\/main`/);
  assert.match(contributing, /Do not force-push without separate owner approval/);
  assert.match(contributing, /PR branch must be up to date with\s+protected `main`/);
  assert.match(agents, /Before creating a task branch or worktree, fetch `origin`/);
  assert.match(agents, /Never use local `main`\s+as a substitute/);
  assert.match(agents, /If `origin\/main` cannot be read, stop/);
});

test('documents automatic Pages publication, guarded manual recovery, and evidence boundaries', () => {
  assert.match(release, /automatically\s+deploys the production site when `main` changes/);
  assert.match(release, /Merge to `main`[\s\S]*triggers the Pages production deployment/);
  assert.match(release, /authorization for the public release/);
  assert.match(release, /no second post-merge production approval/);
  assert.match(release, /manual Wrangler production helper as a routine second release step/);
  assert.match(release, /git ls-remote/);
  assert.match(release, /dedicated clean release\s+checkout/);
  assert.match(release, /https:\/\/eyeoewe\.app\//);
  assert.match(release, /security headers defined in `public\/_headers`/);
  assert.match(release, /`\/privacy\/`, `\/support\/` and `\/delete-account\/` each return their page/);
  assert.doesNotMatch(release + architecture, /eyeoewe\/v1|legacy/);
  assert.match(architecture, /manual Wrangler helper is retained for recovery/);
  assert.match(architecture, /not an equivalent normal release\s+path/);
  assert.doesNotMatch(readme, /following actions require separate, explicit owner approval/);
});

test('keeps the PR template and local tooling boundary lightweight', () => {
  for (const heading of ['Summary', 'Scope and safety', 'Verification', 'Review']) {
    assert.match(pullRequestTemplate, new RegExp(`^## ${heading}$`, 'm'));
  }
  for (const field of ['Linked issue', 'Outcome', 'Task base SHA', 'Local tests', 'Browser or visual review', 'Hosted or deployment boundary', 'Unavailable checks', 'Exact reviewed commit', 'Findings or blockers']) {
    assert.match(pullRequestTemplate, new RegExp(`- ${field}:`));
  }
  assert.match(gitignore, /^\.wrangler\/$/m);
});

// A changed file needs a new URL, so every reference to a servable file in a page or stylesheet carries ?v=
// set to the hash of its bytes. This test is the only one that checks the hash value.
function walk(relative = '') {
  return readdirSync(resolve(process.cwd(), 'public', relative), { withFileTypes: true }).flatMap((entry) => {
    const path = relative ? `${relative}/${entry.name}` : entry.name;
    if (entry.isDirectory()) return path === '.well-known' ? [] : walk(path);
    return [path];
  });
}
const allFiles = walk();
const sources = allFiles.filter((path) => /\.(html|css)$/.test(path));
const servable = allFiles.filter(
  (path) => !/\.html$/.test(path) && !/^_(headers|redirects)$/.test(path) && !/^fonts\/OFL-.*\.txt$/.test(path),
);
const versionOf = (path) => createHash('sha256').update(readFileSync(resolve(process.cwd(), 'public', path))).digest('hex').slice(0, 8);

test('versions every reference to a servable file with the hash of its bytes', () => {
  const problems = [];
  let references = 0;
  for (const source of sources) {
    const text = read(`public/${source}`);
    for (const path of servable) {
      const escaped = path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const pattern = new RegExp(`(?:(?<![\\w./-])/|https://eyeoewe\\.app/)${escaped}(?![\\w./-])`, 'g');
      for (const match of text.matchAll(pattern)) {
        references += 1;
        const version = text.slice(match.index + match[0].length).match(/^\?v=([0-9a-f]{8})(?![0-9a-f])/);
        const expected = versionOf(path);
        if (!version || version[1] !== expected) {
          problems.push(`${source}: ${match[0]} must carry ?v=${expected} (the first 8 hex characters of its SHA-256); set it to that value`);
        }
      }
    }
  }
  assert.ok(references > 0, 'found no references to check');
  assert.equal(problems.length, 0, problems.join('\n'));
});
