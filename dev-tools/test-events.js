#!/usr/bin/env node
/* ===========================================================================
 * Upcoming events: headless test suite (Node + jsdom, no browser)
 *
 *   node dev-tools/test-events.js        (run from the repo root)
 *
 *   A. data layer      scripts/events-data.js: schedule, overrides, dates
 *   B. caption parser  scripts/event-caption-parser.js on real-shaped captions
 *   C. pages           tab strip, series-page hooks, sidebar, data files
 *   D. rendering       /events/, /mixed-signals/ and /open-projector/ in jsdom
 *                      against fixture data
 *   E. instagram feed  scripts/instagram-feed.js, the Action's fetch script
 * ======================================================================== */
'use strict';
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const E = require(path.join(ROOT, 'scripts/events-data.js'));
const P = require(path.join(ROOT, 'scripts/event-caption-parser.js'));

let passed = 0, failed = 0;
const pending = [];
function test(name, fn) {
  pending.push(async () => {
    try { await fn(); passed++; console.log('  ✓ ' + name); }
    catch (e) { failed++; console.log('  ✗ ' + name + '\n      ' + (e && e.message || e)); }
  });
}
function section(name) { pending.push(async () => console.log('\n' + name)); }

/* ── A. data layer ─────────────────────────────────────────────────────── */
section('A. data layer');
const NOW = new Date(2026, 11, 9, 12, 0); // Wed 9 Dec 2026, noon

test('last Tuesday of the month', () => {
  assert.strictEqual(E.isoLocal(E.lastTuesday(2026, 11)).slice(0, 10), '2026-12-29');
  assert.strictEqual(E.isoLocal(E.lastTuesday(2027, 0)).slice(0, 10), '2027-01-26');
  assert.strictEqual(E.isoLocal(E.lastTuesday(2027, 1)).slice(0, 10), '2027-02-23');
});

test('empty data still lists the standing Open Projector schedule', () => {
  const list = E.build({ events: [] }, NOW);
  assert.ok(list.length >= 3);
  assert.ok(list.every((ev) => ev.series === 'open-projector' && ev.generated));
  assert.strictEqual(list[0].start, '2026-12-29T18:00');
  assert.strictEqual(list[0].end, '2026-12-29T21:00');
  assert.strictEqual(list[0].venue, 'Social, Copeland Park');
});

test('an Open Projector entry replaces that month\'s generated session', () => {
  const list = E.build({ events: [{ series: 'open-projector', start: '2027-01-20T19:00', flag: 'Special edition' }] }, NOW);
  const jan = list.filter((ev) => ev.series === 'open-projector' && ev.start.startsWith('2027-01'));
  assert.strictEqual(jan.length, 1);
  assert.strictEqual(jan[0].start, '2027-01-20T19:00');
  assert.strictEqual(jan[0].end, '2027-01-20T21:00', 'series end time fills a blank end');
  assert.strictEqual(jan[0].generated, false);
});

test('a cancelled session hides the generated one and is skipped as "next"', () => {
  const list = E.build({ events: [{ series: 'open-projector', start: '2026-12-29', status: 'cancelled' }] }, NOW);
  const dec = list.filter((ev) => ev.start.startsWith('2026-12'));
  assert.strictEqual(dec.length, 1);
  assert.strictEqual(dec[0].status, 'cancelled');
  assert.strictEqual(E.nextOf(list, 'open-projector').start, '2027-01-26T18:00');
});

test('finished and hidden events drop off; includePast keeps finished', () => {
  const data = { events: [
    { series: 'mixed-signals', start: '2026-11-11T18:00' },
    { series: 'mixed-signals', start: '2027-01-14T18:00', visible: false },
    { series: 'mixed-signals', start: '2027-01-15T18:00' }
  ] };
  const ms = E.build(data, NOW).filter((ev) => ev.series === 'mixed-signals');
  assert.deepStrictEqual(ms.map((ev) => ev.start), ['2027-01-15T18:00']);
  assert.strictEqual(E.build(data, NOW, { includePast: true }).filter((ev) => ev.series === 'mixed-signals').length, 2);
});

test('an event still running counts as upcoming', () => {
  const at = new Date(2026, 11, 29, 19, 30);
  assert.strictEqual(E.nextOf(E.build({ events: [] }, at), 'open-projector').start, '2026-12-29T18:00');
});

test('end time forms: full, bare HH:MM, blank, and before start', () => {
  assert.strictEqual(E.normalise({ series: 'one-off', start: '2027-02-01T19:00', end: '2027-02-01T23:00' }).end, '2027-02-01T23:00');
  assert.strictEqual(E.normalise({ series: 'one-off', start: '2027-02-01T19:00', end: '22:30' }).end, '2027-02-01T22:30');
  assert.strictEqual(E.normalise({ series: 'one-off', start: '2027-02-01T19:00' }).end, '2027-02-01T22:00');
  assert.strictEqual(E.normalise({ series: 'mixed-signals', start: '2027-02-01T21:00' }).end, '2027-02-02T00:00');
});

test('invalid dates are rejected', () => {
  assert.strictEqual(E.normalise({ start: '2027-02-31T18:00' }), null);
  assert.strictEqual(E.normalise({ start: 'next tuesday' }), null);
  assert.strictEqual(E.normalise({}), null);
});

test('one-off defaults, featured pick, unknown series falls back to one-off', () => {
  const list = E.build({ events: [
    { series: 'nope', title: 'Glitch Night', start: '2027-01-02T19:00', venue: 'Somewhere' },
    { series: 'one-off', title: 'Launch', start: '2027-02-02T19:00', featured: true }
  ] }, NOW);
  const g = list.find((ev) => ev.title === 'Glitch Night');
  assert.strictEqual(g.series, 'one-off');
  assert.strictEqual(g.address, '', 'no series address under a custom venue');
  assert.strictEqual(E.featuredOf(list).title, 'Launch');
  assert.strictEqual(E.featuredOf(E.build({ events: [] }, NOW)).start, '2026-12-29T18:00');
});

test('London offset follows BST', () => {
  assert.strictEqual(E.londonOffset(new Date(2027, 0, 26, 18)), '+00:00');
  assert.strictEqual(E.londonOffset(new Date(2027, 6, 27, 18)), '+01:00');
  assert.strictEqual(E.londonOffset(new Date(2027, 2, 28, 0, 30)), '+00:00'); // before 01:00 UTC switch
  assert.strictEqual(E.londonOffset(new Date(2027, 2, 28, 3)), '+01:00');
  assert.strictEqual(E.londonOffset(new Date(2027, 9, 31, 3)), '+00:00');
});

test('JSON-LD Event', () => {
  const ev = E.normalise({ series: 'open-projector', start: '2027-07-27T18:00', status: 'postponed' });
  const ld = E.jsonLd(ev);
  assert.strictEqual(ld['@type'], 'SocialEvent');
  assert.strictEqual(ld.startDate, '2027-07-27T18:00:00+01:00');
  assert.strictEqual(ld.eventStatus, 'https://schema.org/EventPostponed');
  assert.strictEqual(ld.location.name, 'Social, Copeland Park');
  assert.ok(ld.image[0].startsWith('https://phreaking.co.uk/'));
  assert.strictEqual(ld.url, 'https://phreaking.co.uk/open-projector/');
  assert.ok(ld.offers.url.startsWith('https://share.outr-connect.com'));
});

test('date parts', () => {
  const d = E.dateParts(E.normalise({ series: 'mixed-signals', start: '2027-01-14T18:00' }));
  assert.strictEqual(d.long, 'Thursday 14th January 2027');
  assert.strictEqual(d.time, '18:00–20:00');
  assert.strictEqual(d.dow + d.day + d.mon, 'THU14JAN');
});

/* ── B. caption parser ─────────────────────────────────────────────────── */
test('extra links: unsafe dropped, host as default label, capped', () => {
  const ev = E.normalise({ start: '2027-01-14T19:00', links: [
    { url: 'https://www.example.org/info' }, { label: 'Zine', url: '/assets/zine.pdf' },
    { label: 'Bad', url: 'javascript:alert(1)' }, { url: '' }, 'junk',
    { url: 'https://a.co' }, { url: 'https://b.co' }, { url: 'https://c.co' }] });
  assert.deepStrictEqual(ev.links.slice(0, 2), [{ label: 'example.org', url: 'https://www.example.org/info' }, { label: 'Zine', url: '/assets/zine.pdf' }]);
  assert.strictEqual(ev.links.length, E.MAX_LINKS);
  assert.deepStrictEqual(E.normalise({ start: '2027-01-14' }).links, []);
});

section('B. caption parser');
const PNOW = { now: NOW };

test('Open Projector header style', () => {
  const r = P.parse('OPEN PROJECTOR #13 -- 27.01.27\nShow us what you have been making! 18:00 - 21:00\n📍 Social, Copeland Park\nSE15 3SN\nRSVP: eventbrite.co.uk/e/open-projector-123 #computationalart',
    { now: NOW, url: 'https://www.instagram.com/p/DAbc123xyz/?igsh=foo' });
  assert.strictEqual(r.series, 'open-projector');
  assert.strictEqual(r.title, 'Open Projector #13');
  assert.strictEqual(r.start, '2027-01-27T18:00');
  assert.strictEqual(r.end, '2027-01-27T21:00');
  assert.strictEqual(r.venue, 'Social, Copeland Park');
  assert.strictEqual(r.address, 'SE15 3SN');
  assert.strictEqual(r.rsvpUrl, 'https://eventbrite.co.uk/e/open-projector-123');
  assert.strictEqual(r.instagramUrl, 'https://www.instagram.com/p/DAbc123xyz/');
  assert.ok(r.summary.includes('#13'), 'session number survives hashtag stripping');
  assert.ok(!r.summary.includes('#computationalart'));
  assert.deepStrictEqual(r.notes, []);
});

test('Mixed Signals in words, 12-hour range, collaborator label, link in bio', () => {
  const r = P.parse('Mixed Signals is back! Wednesday 14th January, 6-8pm, with KCL Createch.\nLocation: Room MAC302, Macadam Building\nSign up link in bio ✨', PNOW);
  assert.strictEqual(r.series, 'mixed-signals');
  assert.strictEqual(r.start, '2027-01-14T18:00', 'year inferred forward');
  assert.strictEqual(r.end, '2027-01-14T20:00');
  assert.strictEqual(r.flag, 'with KCL Createch');
  assert.strictEqual(r.venue, 'Room MAC302, Macadam Building');
  assert.ok(r.notes.some((n) => /link in bio/.test(n)));
  assert.deepStrictEqual(r.links, []);
});

test('links that are not tickets become extra links', () => {
  const r = P.parse('Glitch Night 14.01.27 19:00\nTickets: https://ra.co/events/1\nZine: https://phreaking.co.uk/zine and https://www.instagram.com/p/x/', PNOW);
  assert.strictEqual(r.rsvpUrl, 'https://ra.co/events/1');
  assert.deepStrictEqual(r.links.map((l) => l.url), ['https://phreaking.co.uk/zine']);
});

test('one-off with emoji title, single start time, ticket host', () => {
  const r = P.parse('🌀 Glitch Textiles Workshop 🌀\nJoin artist Sam for a hands-on session on Sat 7 Feb from 2pm.\n📍 Peckham Levels\n🎟 tickets: https://www.tickettailor.com/events/phreaking/123', PNOW);
  assert.strictEqual(r.series, 'one-off');
  assert.strictEqual(r.title, 'Glitch Textiles Workshop');
  assert.strictEqual(r.kind, 'Workshop');
  assert.strictEqual(r.start, '2027-02-07T14:00');
  assert.strictEqual(r.end, '');
  assert.strictEqual(r.venue, 'Peckham Levels');
  assert.ok(r.rsvpUrl.includes('tickettailor'));
});

test('month-first date and dotted times', () => {
  const r = P.parse('Save the date!\nPhreaking film night\nMarch 3rd 7.30pm–10pm', PNOW);
  assert.strictEqual(r.title, 'Phreaking film night');
  assert.strictEqual(r.kind, 'Screening');
  assert.strictEqual(r.start, '2027-03-03T19:30');
  assert.strictEqual(r.end, '2027-03-03T22:00');
});

test('a date later this month keeps this year; ISO dates; 24h single time', () => {
  assert.strictEqual(P.parse('Open Projector 29th December', PNOW).start, '2026-12-29');
  assert.strictEqual(P.parse('Talk on 2027-04-02, doors 19:00', PNOW).start, '2027-04-02T19:00');
});

test('nothing to read gives blanks and notes, never a guess', () => {
  const r = P.parse('no date here, just vibes', PNOW);
  assert.strictEqual(r.start, '');
  assert.ok(r.notes.some((n) => /No date/.test(n)));
});

test('numbers that are not times are not read as times', () => {
  const r = P.parse('Open Projector, 26.01.27. Bring 2-3 friends!', PNOW);
  assert.strictEqual(r.start, '2027-01-26');
});

test('"special edition" mid-sentence becomes the label', () => {
  assert.strictEqual(P.parse('OPEN PROJECTOR #14 -- 23.02.27\nSPECIAL EDITION at the Southbank Centre! 18:30 - 21:30', PNOW).flag, 'Special edition');
});

test('Instagram link forms', () => {
  assert.strictEqual(P.normaliseInstagramUrl('instagram.com/reel/Cx_9-a/'), 'https://www.instagram.com/reel/Cx_9-a/');
  assert.strictEqual(P.normaliseInstagramUrl('https://www.instagram.com/phreaking_collective/p/AbC/'), 'https://www.instagram.com/p/AbC/');
  assert.strictEqual(P.normaliseInstagramUrl('https://example.com'), '');
});

/* ── C. pages ──────────────────────────────────────────────────────────── */
section('C. pages and data files');
const TAB_PAGES = {
  'events/index.html': '/events/',
  'mixed-signals/index.html': '/mixed-signals/',
  'open-projector/index.html': '/open-projector/',
  'past-events/index.html': '/past-events/'
};
Object.entries(TAB_PAGES).forEach(([file, current]) => {
  test(file + ': tab strip with the right tab current', () => {
    const html = read(file);
    const nav = /<nav class="ev-tabs"[\s\S]*?<\/nav>/.exec(html);
    assert.ok(nav, 'no .ev-tabs nav');
    const cur = [...nav[0].matchAll(/<a href="([^"]+)"([^>]*)>/g)].filter((m) => /aria-current="page"/.test(m[2]));
    assert.strictEqual(cur.length, 1);
    assert.strictEqual(cur[0][1], current);
    assert.ok(/href="\/styles\/events\.css"/.test(html), 'events.css not linked');
    assert.ok(new RegExp('data-sidebar-active="' + current.replace(/\//g, '\\/') + '"').test(html), 'sidebar hint');
  });
});

['mixed-signals', 'open-projector'].forEach((series) => {
  test(series + ': next-event hooks, script order, no hard-coded dates', () => {
    const html = read(series + '/index.html');
    assert.ok(html.includes('data-next-series="' + series + '"'));
    ['heading', 'date', 'flag', 'location', 'rsvp', 'map'].forEach((k) => assert.ok(html.includes('data-next="' + k + '"'), 'missing data-next=' + k));
    assert.ok(html.indexOf('src="/scripts/events-data.js"') > 0 && html.indexOf('src="/scripts/events-data.js"') < html.indexOf('src="/scripts/series-next.js"'));
    assert.ok(!/SPECIAL_EVENT/.test(html));
    assert.ok(!/11th November 2026/.test(html));
    assert.ok(!/mapsdirections\.info/.test(html));
  });
});

test('sidebar: events links to /events/ with its pages listed', () => {
  const html = read('partials/sidebar.html');
  assert.ok(html.includes('href="https://phreaking.co.uk/events/"'));
  assert.ok(!/<details>/.test(html));
  ['mixed-signals', 'open-projector', 'past-events'].forEach((p) => assert.ok(html.includes('/' + p + '/')));
});

test('data files parse and every entry normalises', () => {
  const up = JSON.parse(read('json/upcoming-events.json'));
  assert.ok(Array.isArray(up.events));
  up.events.forEach((e) => assert.ok(E.normalise(e), 'bad entry ' + JSON.stringify(e)));
  assert.ok(Array.isArray(JSON.parse(read('json/instagram-drafts.json')).drafts));
});

test('sitemap lists /events/', () => assert.ok(read('sitemap.xml').includes('https://phreaking.co.uk/events/')));

test('editor loads the upcoming module and its dependencies in order', () => {
  const html = read('jsonedit.html');
  const a = html.indexOf('/scripts/events-data.js'), b = html.indexOf('/scripts/event-caption-parser.js'), c = html.indexOf('/scripts/jsonedit-upcoming.js');
  assert.ok(a > 0 && a < c && b < c);
  assert.ok(html.includes('id="upModal"') && html.includes('openUpModal()'));
});

/* ── D. rendering in jsdom ─────────────────────────────────────────────── */
section('D. rendering (jsdom)');
let JSDOM;
try { ({ JSDOM } = require(path.join(__dirname, 'node_modules/jsdom'))); } catch (e) { JSDOM = null; }

function day(offsetDays, time) {
  const d = new Date(); d.setDate(d.getDate() + offsetDays);
  return E.isoLocal(d).slice(0, 10) + (time ? 'T' + time : '');
}

async function renderPage(file, data, scripts, hash) {
  const html = read(file).replace(/<script[^>]*src="[^"]*"[^>]*><\/script>/g, '');
  const dom = new JSDOM(html, { url: 'https://phreaking.co.uk/' + file.replace('index.html', '') + (hash || ''), runScripts: 'outside-only' });
  const w = dom.window;
  w.fetch = (url) => Promise.resolve({
    ok: true, status: 200,
    json: () => Promise.resolve(JSON.parse(JSON.stringify(data)))
  });
  w.console.warn = () => {};
  scripts.forEach((s) => w.eval(read(s)));
  await new Promise((r) => setTimeout(r, 20));
  return w.document;
}

const FIXTURE = { events: [
  { id: 'gn', series: 'one-off', title: 'Glitch <Night>', kind: 'Performance', start: day(5, '19:00'), end: day(5, '23:00'),
    links: [{ label: 'Line-up', url: 'https://example.org/lineup' }, { label: 'x', url: 'javascript:alert(2)' }],
    venue: 'The Room', address: '1 Road, London E1 1AA', rsvpUrl: 'https://ra.co/x', instagramUrl: 'https://www.instagram.com/p/abc/' },
  { id: 'ms', series: 'mixed-signals', title: 'Mixed Signals #9', start: day(12, '18:00'), flag: 'with KCL Createch',
    venue: 'Room MAC302, Macadam Building', address: "King's College London, Strand, London WC2R 2LS", rsvpUrl: 'https://share.outr-connect.com/e/1',
    links: [{ label: 'Sign-up form', url: 'https://forms.example/ms9' }] },
  { id: 'old', series: 'one-off', title: 'Old Thing', start: day(-3, '19:00') },
  { id: 'js', series: 'one-off', title: 'Bad link', start: day(20, '19:00'), rsvpUrl: 'javascript:alert(1)' }
] };

test('/events/: next up, list, series cards, count, escaping, JSON-LD', async () => {
  if (!JSDOM) throw new Error('jsdom missing: run npm install in dev-tools');
  const doc = await renderPage('events/index.html', FIXTURE, ['scripts/events-data.js', 'scripts/events-page.js']);
  const next = doc.querySelector('#ev-next .ev-next');
  assert.ok(next, 'no featured card');
  assert.ok(next.querySelector('h3').textContent === 'Glitch <Night>', 'title escaped and shown');
  assert.ok(!doc.querySelector('#ev-next night'), 'no injected element');
  assert.ok(next.querySelector('a[href="https://ra.co/x"]'));
  assert.strictEqual(next.querySelector('a[href="https://example.org/lineup"]').textContent, 'Line-up ↗');
  const rows = [...doc.querySelectorAll('#ev-list .ev-row')];
  assert.ok(rows.length >= 3);
  assert.ok(!doc.body.textContent.includes('Old Thing'), 'finished event hidden');
  assert.ok(!doc.querySelector('a[href^="javascript:"]'), 'unsafe link dropped');
  assert.ok(!doc.getElementById('ev-list-section').hidden);
  assert.ok(/Next: /.test(doc.querySelector('[data-series-next="mixed-signals"]').textContent));
  assert.ok(+doc.querySelector('[data-ev-count]').textContent >= 3);
  const ld = [...doc.querySelectorAll('script[type="application/ld+json"]')].map((s) => JSON.parse(s.textContent)).find((j) => j['@graph']);
  assert.ok(ld && ld['@graph'].length === rows.length + 1);
});

test('/events/: each event opens as a card with its own link', async () => {
  if (!JSDOM) throw new Error('jsdom missing');
  const scripts = ['scripts/events-data.js', 'scripts/event-modal.js', 'scripts/events-page.js'];
  let doc = await renderPage('events/index.html', FIXTURE, scripts, '#ms');
  const modal = doc.querySelector('.evm');
  assert.ok(modal, 'pop-up created');
  assert.strictEqual(modal.getAttribute('aria-hidden'), 'false', 'opened from the link');
  assert.strictEqual(doc.querySelector('.evm__title').textContent, 'Mixed Signals #9');
  assert.ok([...doc.querySelectorAll('.evm__ticket a')].some((a) => a.getAttribute('href') === 'https://forms.example/ms9'));
  assert.ok(doc.querySelector('.ev-row__title[href="#ms"], .ev-open[href="#ms"]'), 'titles link to the card');
  doc = await renderPage('events/index.html', FIXTURE, scripts, '#old');
  assert.ok(/finished/.test(doc.querySelector('.evm__notice').textContent), 'an old link still opens, marked finished');
  doc = await renderPage('events/index.html', FIXTURE, scripts, '#nope');
  assert.strictEqual(doc.querySelector('.evm').getAttribute('aria-hidden'), 'true', 'unknown link: nothing opens');
});

test('calendar: every calendar button goes to /calendar/, which offers the subscribe choices', async () => {
  for (const f of ['events/index.html', 'mixed-signals/index.html', 'open-projector/index.html', 'calendar/index.html']) {
    assert.ok(!read(f).includes('calendar/index.html'), f + ' links to /calendar/ without index.html');
  }
  for (const f of ['mixed-signals/index.html', 'open-projector/index.html']) {
    assert.ok(read(f).includes('<a class="ev-btn ev-btn--sm" href="/calendar/">+ Add to calendar</a>'), f);
  }
  assert.ok(read('events/index.html').includes('data-cal-subscribe'), '/events/ has the subscribe button');
  assert.ok(read('sitemap.xml').includes('https://phreaking.co.uk/calendar/'));
  if (!JSDOM) throw new Error('jsdom missing');
  const doc = await renderPage('events/index.html', FIXTURE, ['scripts/calendar-subscribe.js', 'scripts/events-data.js', 'scripts/events-page.js']);
  assert.ok([...doc.querySelectorAll('#ev-next a.ev-btn')].some((a) => a.getAttribute('href') === '/calendar/' && /Calendar/.test(a.textContent)));
  const sub = doc.querySelector('[data-cal-subscribe]');
  const choices = sub.querySelector('.cal-sub__choices');
  assert.ok(choices.hidden, 'choices start closed on /events/');
  sub.querySelector('.cal-sub__toggle').click();
  assert.ok(!choices.hidden, 'button opens the choices');
  assert.ok(sub.querySelector('a[href^="webcal://calendar.google.com/"]'), 'Apple Calendar subscribes via webcal');
  const cal = await renderPage('calendar/index.html', FIXTURE, ['scripts/calendar-subscribe.js']);
  assert.ok(!cal.querySelector('.cal-sub__choices').hidden, 'choices shown straight away on /calendar/');
  assert.strictEqual(cal.querySelectorAll('.cal-sub__choice').length, 4);
});

test('homepage: Next up card with a link to /events/ under it', async () => {
  const html = read('index.html');
  assert.ok(html.indexOf('id="ev-next"') > 0 && html.indexOf('href="/events/"', html.indexOf('id="ev-next"')) > 0);
  assert.ok(!html.includes('phreaking.co.uk/calendar"'), 'calendar link is /calendar/');
  if (!JSDOM) throw new Error('jsdom missing');
  const doc = await renderPage('index.html', FIXTURE, ['scripts/events-data.js', 'scripts/events-page.js']);
  assert.strictEqual(doc.querySelector('#ev-next h3').textContent, 'Glitch <Night>');
  assert.ok([...doc.querySelectorAll('#ev-next .ev-actions a')].some((a) => a.getAttribute('href') === '/events/'), 'events link sits with the card buttons');
});

test('pop-up is wired into /events/, /past-events/ and CWSA links', () => {
  for (const f of ['events/index.html', 'past-events/index.html']) {
    const html = read(f);
    assert.ok(html.includes('/styles/event-modal.css'), f + ' css');
    assert.ok(html.indexOf('src="/scripts/event-modal.js"') > 0, f + ' js');
  }
  const pe = read('past-events/index.html');
  assert.ok(pe.indexOf('src="/scripts/event-modal.js"') < pe.indexOf('src="/scripts/past-events.js"'), 'loaded before past-events.js');
  assert.ok(/fromHash/.test(read('scripts/cwsa-events.js')));
});

test('/events/: no data file still shows Open Projector', async () => {
  if (!JSDOM) throw new Error('jsdom missing');
  const doc = await renderPage('events/index.html', { events: [] }, ['scripts/events-data.js', 'scripts/events-page.js']);
  assert.ok(/Open Projector/.test(doc.querySelector('#ev-next h3').textContent));
  assert.ok(/to be announced/.test(doc.querySelector('[data-series-next="mixed-signals"]').textContent));
});

test('/mixed-signals/: next session filled from data', async () => {
  if (!JSDOM) throw new Error('jsdom missing');
  const doc = await renderPage('mixed-signals/index.html', FIXTURE, ['scripts/events-data.js', 'scripts/series-next.js']);
  const date = doc.querySelector('[data-next="date"]');
  assert.strictEqual(date.getAttribute('datetime'), day(12, '18:00'));
  assert.ok(/18:00 - 20:00$/.test(date.textContent));
  assert.ok(/with KCL Createch/.test(doc.querySelector('[data-next="heading"]').textContent));
  assert.strictEqual(doc.querySelector('[data-next="rsvp"]').getAttribute('href'), 'https://share.outr-connect.com/e/1');
  assert.ok(doc.querySelector('[data-next="map"]').getAttribute('src').includes('Macadam'));
  assert.strictEqual(doc.querySelector('[data-next="map-block"]').hidden, false);
  const links = doc.querySelector('[data-next="links"]');
  assert.strictEqual(links.hidden, false);
  assert.strictEqual(links.querySelector('a').getAttribute('href'), 'https://forms.example/ms9');
});

test('/mixed-signals/: nothing scheduled says "to be announced"', async () => {
  if (!JSDOM) throw new Error('jsdom missing');
  const doc = await renderPage('mixed-signals/index.html', { events: [] }, ['scripts/events-data.js', 'scripts/series-next.js']);
  assert.ok(/to be announced/i.test(doc.querySelector('[data-next="heading"]').textContent));
  assert.ok(doc.querySelector('[data-next="map-block"]').hidden);
  assert.ok(doc.querySelector('[data-next="links"]').hidden);
  assert.ok(doc.querySelector('[data-next="rsvp"]').href.includes('instagram.com'));
});

test('/open-projector/: automatic date, and a special edition glows', async () => {
  if (!JSDOM) throw new Error('jsdom missing');
  let doc = await renderPage('open-projector/index.html', { events: [] }, ['scripts/events-data.js', 'scripts/series-next.js']);
  const auto = E.nextOf(E.build({ events: [] }, new Date()), 'open-projector');
  assert.strictEqual(doc.querySelector('[data-next="date"]').getAttribute('datetime'), auto.start);
  assert.ok(!doc.querySelector('[data-next="block"]').classList.contains('is-special'));

  const special = { events: [{ series: 'open-projector', start: day(2, '19:00') }] };
  doc = await renderPage('open-projector/index.html', special, ['scripts/events-data.js', 'scripts/series-next.js']);
  assert.ok(doc.querySelector('[data-next="block"]').classList.contains('is-special'));
  assert.strictEqual(doc.querySelector('[data-next="flag"]').textContent, 'Special edition');
});

/* ── E. Instagram feed ─────────────────────────────────────────────────── */
section('E. Instagram feed (Behold JSON)');
const IG = require(path.join(ROOT, 'scripts/instagram-feed.js'));
const FEED_NOW = new Date(2026, 11, 9, 9, 0);
const sizes = (n) => ({
  small: { mediaUrl: 'https://behold.pictures/' + n + '/s.webp', width: 400, height: 400 },
  medium: { mediaUrl: 'https://behold.pictures/' + n + '/m.webp', width: 700, height: 700 },
  large: { mediaUrl: 'https://behold.pictures/' + n + '/l.webp', width: 1000, height: 1000 },
  full: { mediaUrl: 'https://behold.pictures/' + n + '/f.webp', width: 1080, height: 1080 }
});
const FEED = {
  username: 'phreaking_collective', followersCount: 1000,
  posts: [
    { id: '111', timestamp: '2026-12-08T18:02:11+0000', permalink: 'https://www.instagram.com/p/AAA111/', mediaType: 'IMAGE',
      mediaUrl: 'https://scontent.example/raw1.jpg', caption: 'MIXED SIGNALS #9 -- 14.01.27\n18:00 - 20:00, with KCL Createch.\n📍 Room MAC302, Macadam Building\n#creativecoding',
      prunedCaption: 'MIXED SIGNALS #9 -- 14.01.27', altText: 'Mixed Signals poster', sizes: sizes('111') },
    { id: '222', timestamp: '2026-12-01T12:00:00+0000', permalink: 'https://www.instagram.com/reel/BBB222/', mediaType: 'VIDEO', isReel: true,
      mediaUrl: 'https://scontent.example/vid.mp4', thumbnailUrl: 'https://scontent.example/thumb.jpg', caption: 'Thanks everyone who came to Open Projector last night! 💛', sizes: sizes('222') },
    { id: '333', timestamp: '2026-11-20T12:00:00+0000', permalink: 'https://www.instagram.com/p/CCC333/', mediaType: 'CAROUSEL_ALBUM',
      caption: 'Photos from Film Night 25.11.26', children: [{ id: 'c1', mediaType: 'IMAGE', sizes: sizes('c1') }] },
    { id: '444', timestamp: '2026-08-01T12:00:00+0000', permalink: 'https://www.instagram.com/p/DDD444/', mediaType: 'IMAGE', caption: 'Old post 01.09.26', sizes: sizes('444') }
  ]
};

test('feed shapes: v2 object, v1 bare array, advanced "media"', () => {
  assert.strictEqual(IG.postsOf(FEED).length, 4);
  assert.strictEqual(IG.postsOf(FEED.posts).length, 4);
  assert.strictEqual(IG.postsOf({ media: FEED.posts }).length, 4);
  assert.deepStrictEqual(IG.postsOf({ error: 'paused' }), []);
  assert.deepStrictEqual(IG.postsOf(null), []);
});

test('image choice: Behold large WebP, carousel first child', () => {
  assert.strictEqual(IG.imageOf(FEED.posts[0]), 'https://behold.pictures/111/l.webp');
  assert.strictEqual(IG.imageOf(FEED.posts[2]), 'https://behold.pictures/c1/l.webp');
  assert.strictEqual(IG.imageOf({ mediaType: 'VIDEO', thumbnailUrl: 't.jpg' }), 't.jpg');
});

test('merge drafts new posts, newest first, with parser hints; skips old ones', () => {
  const { file, added, skipped } = IG.merge({ feedUrl: 'https://feeds.behold.so/x', drafts: [] }, FEED, FEED_NOW);
  assert.deepStrictEqual(added.map((d) => d.igId), ['111', '222', '333']);
  assert.strictEqual(skipped, 1, 'post older than 60 days skipped');
  const ms = added[0];
  assert.strictEqual(ms.id, 'ig-111');
  assert.strictEqual(ms.status, 'new');
  assert.strictEqual(ms.url, 'https://www.instagram.com/p/AAA111/');
  assert.strictEqual(ms.imageAlt, 'Mixed Signals poster');
  assert.deepStrictEqual(ms.hint, { date: '2027-01-14', series: 'mixed-signals', isEvent: true, past: false });
  assert.strictEqual(added[1].hint.isEvent, false, 'thank-you post has no date');
  assert.strictEqual(added[2].hint.past, true, 'photos post refers to a past date');
  assert.strictEqual(file.feedUrl, 'https://feeds.behold.so/x');
  assert.ok(file.lastFetched.startsWith('2026-12-09'));
});

test('merge never re-adds a post, whatever its status, and keeps statuses', () => {
  const first = IG.merge({ drafts: [] }, FEED, FEED_NOW).file;
  first.drafts.find((d) => d.igId === '222').status = 'dismissed';
  first.drafts.find((d) => d.igId === '111').status = 'promoted';
  const second = IG.merge(first, FEED, FEED_NOW);
  assert.strictEqual(second.added.length, 0);
  assert.strictEqual(second.file.drafts.length, 3);
  assert.strictEqual(second.file.drafts.find((d) => d.igId === '222').status, 'dismissed');
  // A pasted draft of the same post (matched by link) also blocks it.
  const pasted = IG.merge({ drafts: [{ id: 'draft-x', source: 'paste', url: 'instagram.com/p/AAA111', status: 'new' }] }, FEED, FEED_NOW);
  assert.ok(!pasted.added.some((d) => d.igId === '111'));
});

test('prune shrinks old finished drafts to tombstones that still block re-adding', () => {
  const later = new Date(2027, 3, 1);
  const file = IG.merge({ drafts: [] }, FEED, FEED_NOW).file;
  file.drafts.forEach((d) => { d.status = 'dismissed'; });
  const pruned = IG.prune(file.drafts, later);
  assert.ok(pruned.every((d) => !d.caption && d.igId && d.status === 'dismissed'));
  assert.strictEqual(IG.merge({ drafts: pruned }, FEED, later).added.length, 0);
});

test('every picture of a post: carousel slides, single image, video cover', () => {
  const sz = (u) => ({ large: { mediaUrl: u } });
  const carousel = { id: 'c', mediaType: 'CAROUSEL_ALBUM', children: [
    { mediaType: 'IMAGE', sizes: sz('https://x/1.webp') }, { mediaType: 'VIDEO', thumbnailUrl: 'https://x/2.jpg' },
    { mediaType: 'IMAGE', sizes: sz('https://x/1.webp') }] };
  assert.deepStrictEqual(IG.imagesOf(carousel), ['https://x/1.webp', 'https://x/2.jpg'], 'slides in order, no repeats');
  assert.deepStrictEqual(IG.imagesOf({ mediaType: 'IMAGE', sizes: sz('https://x/a.webp') }), ['https://x/a.webp']);
  assert.deepStrictEqual(IG.imagesOf({ mediaType: 'VIDEO', thumbnailUrl: 'https://x/v.jpg' }), ['https://x/v.jpg']);
  const d = IG.draftFromPost(Object.assign({ permalink: 'https://www.instagram.com/p/c/', caption: '' }, carousel), new Date());
  assert.deepStrictEqual(d.images, ['https://x/1.webp', 'https://x/2.jpg']);
  assert.strictEqual(d.image, 'https://x/1.webp');
});

test('a caption\'s date is read relative to when it was posted', () => {
  const post = { id: 'p1', permalink: 'https://www.instagram.com/p/p1/', timestamp: '2026-11-18T10:00:00+0000',
    caption: 'Open Projector returns on 24 Nov! 18:00-21:00' };
  const d = IG.draftFromPost(post, new Date(2026, 11, 9));
  assert.strictEqual(d.hint.date, '2026-11-24', 'not next year');
  assert.strictEqual(d.hint.past, true);
});

test('serialise keeps feedUrl and lastFetched', () => {
  const out = JSON.parse(IG.serialise({ feedUrl: 'https://feeds.behold.so/x', lastFetched: 'T', drafts: [{ id: 'a' }] }));
  assert.deepStrictEqual(Object.keys(out), ['feedUrl', 'lastFetched', 'drafts']);
});

test('fetch script (the GitHub Action): writes only when there are new posts', () => {
  const os = require('os');
  const { execFileSync } = require('child_process');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ig-drafts-'));
  const file = path.join(dir, 'drafts.json');
  const stub = path.join(dir, 'stub.js');
  fs.writeFileSync(stub, 'globalThis.fetch = async (u) => (console.log("FETCH " + u), { ok: true, status: 200, json: async () => (' + JSON.stringify({ posts: FEED.posts.slice(0, 2).map((p) => Object.assign({}, p, { timestamp: new Date().toISOString().replace("Z", "+0000") })) }) + ') });');
  const run = (env) => execFileSync(process.execPath, ['--require', stub, path.join(ROOT, 'dev-tools/fetch-instagram-drafts.js')],
    { env: Object.assign({}, process.env, { INSTAGRAM_DRAFTS_FILE: file }, env), encoding: 'utf8' });
  try {
    assert.ok(/^https:\/\/feeds\.behold\.so\//.test(IG.DEFAULT_FEED_URL));
    fs.writeFileSync(file, IG.serialise({ feedUrl: '', drafts: [] }));
    const first = run({});
    assert.ok(first.includes('FETCH ' + IG.DEFAULT_FEED_URL), 'no feedUrl in the file: built-in feed used');
    assert.ok(/2 new/.test(first));
    assert.strictEqual(JSON.parse(fs.readFileSync(file, 'utf8')).feedUrl, '', 'built-in URL not written back');
    assert.ok(run({ INSTAGRAM_FEED_URL: 'https://feeds.behold.so/env' }).includes('FETCH https://feeds.behold.so/env'), 'env override wins');
    fs.writeFileSync(file, IG.serialise({ feedUrl: 'https://feeds.behold.so/test', drafts: [] }));
    const own = run({});
    assert.ok(own.includes('FETCH https://feeds.behold.so/test') && /2 new/.test(own), 'file feedUrl replaces the built-in one');
    const after = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.strictEqual(after.drafts.length, 2);
    assert.strictEqual(after.feedUrl, 'https://feeds.behold.so/test');
    const mtime = fs.statSync(file).mtimeMs;
    assert.ok(/0 new/.test(run({})));
    assert.strictEqual(fs.statSync(file).mtimeMs, mtime, 'no write when nothing is new');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('workflow: daily schedule, manual run, commits only the drafts file', () => {
  const yml = read('.github/workflows/instagram-drafts.yml');
  assert.ok(/schedule:/.test(yml) && /workflow_dispatch:/.test(yml));
  assert.ok(/contents: write/.test(yml));
  assert.ok(/node dev-tools\/fetch-instagram-drafts\.js/.test(yml));
  assert.ok(/git add json\/instagram-drafts\.json/.test(yml));
});

test('editor loads the feed module before the upcoming module', () => {
  const html = read('jsonedit.html');
  const f = html.indexOf('src="/scripts/instagram-feed.js"'), u = html.indexOf('src="/scripts/jsonedit-upcoming.js"');
  assert.ok(f > 0 && f < u);
  assert.ok(html.includes('upFetchInstagram()') && html.includes('upFeedSettings()'));
});

(async () => {
  for (const t of pending) await t();
  console.log('\n' + passed + ' passed, ' + failed + ' failed');
  process.exit(failed ? 1 : 0);
})();
