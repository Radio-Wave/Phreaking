#!/usr/bin/env node
/* ===========================================================================
 * Share pages: one small page per event, so a link pasted into iMessage,
 * WhatsApp, Instagram DMs etc. previews with THAT event's poster and title.
 *
 * Link previews never see the "#..." part of a URL and never run the page's
 * scripts, so /events/#wave-collapse always previewed as the plain /events/
 * page. Each event now also lives at its own address:
 *
 *   /events/e/<id>/        upcoming events   → opens /events/#<id>
 *   /past-events/e/<id>/   past event cards  → opens /past-events/#<id>
 *
 * Each share page is a copy of the real page with the event's own title,
 * description and image in its <head>. A one-line script swaps the address
 * to the normal "#" link before anything renders, so visitors get exactly
 * the same page with the card open. Nothing redirects, so a preview fetcher
 * always reads the event's tags.
 *
 * Run at deploy time by .github/workflows/deploy-pages.yml into _site only;
 * the pages are never committed. To try it locally:
 *   node dev-tools/build-share-pages.js <out-dir> [upcoming-events.json]
 * (events/e/ and past-events/e/ are in .gitignore for that reason.)
 * ======================================================================== */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const E = require(path.join(ROOT, 'scripts', 'events-data.js'));
const SITE = 'https://phreaking.co.uk';

const outDir = path.resolve(process.argv[2] || '_site');
const upcomingPath = process.argv[3] || path.join(ROOT, 'json', 'upcoming-events.json');

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function abs(url) {
  if (!url) return '';
  if (/^https?:\/\//i.test(url)) return url;
  return SITE + (url.charAt(0) === '/' ? '' : '/') + url;
}
function clip(s, n) {
  s = String(s || '').replace(/\s+/g, ' ').trim();
  return s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : s;
}
/* Only ids that are safe as a folder name and a URL segment. */
function safeId(id) { return /^[a-z0-9][a-z0-9._-]{0,120}$/i.test(String(id || '')); }

/* Swap a page's own title, description, image and URL tags for the event's. */
function sharePage(template, pagePath, id, meta) {
  const shareUrl = SITE + pagePath + 'e/' + id + '/';
  let html = template;
  const set = (re, tag) => {
    if (re.test(html)) html = html.replace(re, tag);
    else html = html.replace('</head>', '  ' + tag + '\n</head>');
  };
  const title = meta.title + ' — Phreaking Collective';
  set(/<title>[\s\S]*?<\/title>/i, '<title>' + esc(title) + '</title>');
  set(/<meta\s+name="description"[^>]*>/i, '<meta name="description" content="' + esc(meta.description) + '">');
  set(/<meta\s+property="og:title"[^>]*>/i, '<meta property="og:title" content="' + esc(meta.title) + '">');
  set(/<meta\s+property="og:description"[^>]*>/i, '<meta property="og:description" content="' + esc(meta.description) + '">');
  set(/<meta\s+property="og:url"[^>]*>/i, '<meta property="og:url" content="' + esc(shareUrl) + '">');
  set(/<meta\s+name="twitter:title"[^>]*>/i, '<meta name="twitter:title" content="' + esc(meta.title) + '">');
  set(/<meta\s+name="twitter:description"[^>]*>/i, '<meta name="twitter:description" content="' + esc(meta.description) + '">');
  if (meta.image) {
    set(/<meta\s+property="og:image"[^>]*>/i, '<meta property="og:image" content="' + esc(meta.image) + '">');
    set(/<meta\s+name="twitter:image"[^>]*>/i, '<meta name="twitter:image" content="' + esc(meta.image) + '">');
    html = html.replace(/\s*<meta\s+property="og:image:(alt|width|height|type)"[^>]*>/gi, '');
    if (meta.imageAlt) set(/<meta\s+property="og:image:alt"[^>]*>/i, '<meta property="og:image:alt" content="' + esc(meta.imageAlt) + '">');
  }
  set(/<meta\s+name="twitter:card"[^>]*>/i, '<meta name="twitter:card" content="summary_large_image">');
  // Search engines should keep indexing the real page, not every copy of it.
  set(/<link\s+rel="canonical"[^>]*>/i, '<link rel="canonical" href="' + esc(SITE + pagePath) + '">');
  // Before anything else runs: show the normal address, with the card's "#".
  const swap = '<script>history.replaceState(null, "", ' + JSON.stringify(pagePath) +
    ' + location.search + ' + JSON.stringify('#' + id) + ');</script>';
  html = html.replace(/<head([^>]*)>/i, (m) => m + '\n  ' + swap);
  return html;
}

function write(rel, html) {
  const file = path.join(outDir, rel, 'index.html');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, html);
}

/* ── Upcoming events (and recently finished ones, so old links still work) ── */
function upcoming() {
  const template = fs.readFileSync(path.join(ROOT, 'events', 'index.html'), 'utf8');
  let data = { events: [] };
  try { data = JSON.parse(fs.readFileSync(upcomingPath, 'utf8')); } catch (e) { console.warn('No upcoming events file: ' + e.message); }
  // Twelve months of standing sessions, so links shared well ahead still preview.
  const events = E.build(data, new Date(), { includePast: true, horizonMonths: 12 });
  let n = 0;
  events.forEach((ev) => {
    if (!safeId(ev.id)) return;
    const d = E.dateParts(ev);
    const when = [d.long, d.time].filter(Boolean).join(', ');
    const where = [ev.venue].filter(Boolean).join('');
    const lead = [when, where].filter(Boolean).join(' · ');
    const status = ev.status === 'cancelled' ? 'Cancelled. ' : ev.status === 'postponed' ? 'Postponed. ' : '';
    write(path.join('events', 'e', ev.id), sharePage(template, '/events/', ev.id, {
      title: ev.title,
      description: clip(status + lead + (ev.summary ? ' — ' + ev.summary : ''), 200),
      image: abs(ev.image),
      imageAlt: ev.imageAlt || ev.title
    }));
    n++;
  });
  return n;
}

/* ── Past event cards (the ones that open in the shared event card) ── */
function past() {
  const template = fs.readFileSync(path.join(ROOT, 'past-events', 'index.html'), 'utf8');
  const graph = JSON.parse(fs.readFileSync(path.join(ROOT, 'json', 'schema.json'), 'utf8'))['@graph'] || [];
  let n = 0;
  graph.forEach((ev) => {
    if (!ev || ev.pastEvents !== true || ev.visible === false) return;
    // Same id the page gives the card: the part of @id after "#", "event-" first.
    let id = String(ev['@id'] || '').split('#')[1] || '';
    if (id && id.indexOf('event-') !== 0) id = 'event-' + id;
    if (!safeId(id)) return;
    const img = (Array.isArray(ev.images) ? ev.images : [])[0] || {};
    write(path.join('past-events', 'e', id), sharePage(template, '/past-events/', id, {
      title: ev.name || 'Past event',
      description: clip([ev.displayDate, ev.description].filter(Boolean).join(' — '), 200),
      image: abs(img.full || img.src),
      imageAlt: img.alt || ev.name
    }));
    n++;
  });
  return n;
}

const a = upcoming();
const b = past();
console.log('Share pages: ' + a + ' upcoming, ' + b + ' past → ' + outDir);
