#!/usr/bin/env node
/* ===========================================================================
 * Fetch new Instagram posts into json/instagram-drafts.json
 *
 * Run by .github/workflows/instagram-drafts.yml once a day, or by hand:
 *   node dev-tools/fetch-instagram-drafts.js
 *
 * The feed URL comes from json/instagram-drafts.json ("feedUrl", set in the
 * editor's 📅 Upcoming → ⚙ Feed), or INSTAGRAM_FEED_URL to override it.
 * Writes the file only when there are new posts, so a quiet day makes no
 * commit. Exits 0 with a message when no feed is set up yet.
 * ======================================================================== */
'use strict';
const fs = require('fs');
const path = require('path');
const Feed = require('../scripts/instagram-feed.js');

// INSTAGRAM_DRAFTS_FILE is for the tests, which must not touch the real file.
const FILE = process.env.INSTAGRAM_DRAFTS_FILE || path.join(__dirname, '..', 'json', 'instagram-drafts.json');

async function main() {
  const current = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : { drafts: [] };
  const feedUrl = (process.env.INSTAGRAM_FEED_URL || current.feedUrl || '').trim();
  if (!feedUrl) {
    console.log('No Instagram feed URL set (json/instagram-drafts.json "feedUrl"). Nothing to do.');
    return;
  }
  if (!/^https:\/\//.test(feedUrl)) throw new Error('feedUrl must be an https:// URL');

  const res = await fetch(feedUrl, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`Feed request failed: HTTP ${res.status}`);
  const feed = await res.json();

  const posts = Feed.postsOf(feed);
  if (!posts.length) console.log('Feed returned no posts (check the feed is not paused in Behold).');

  const { file, added, skipped } = Feed.merge(current, feed, new Date());
  console.log(`${posts.length} posts in feed: ${added.length} new, ${skipped} already drafted or too old.`);
  added.forEach((d) => {
    const first = (d.caption.split('\n').find((l) => l.trim()) || '').slice(0, 70);
    console.log(`  + ${d.hint.date || 'no date'}  ${first}`);
  });

  if (added.length) {
    if (!current.feedUrl) file.feedUrl = '';      // an env override is not written back
    fs.writeFileSync(FILE, Feed.serialise(file));
    console.log('Updated json/instagram-drafts.json');
  }
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
