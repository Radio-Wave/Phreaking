/* ===========================================================================
 * Instagram feed -> event drafts
 *
 * Recent posts are read from a JSON feed of the Phreaking Instagram account
 * (Behold, https://behold.so: it holds the Meta app, so this site needs none;
 * the free plan gives the 6 newest posts, refreshed daily). The Phreaking feed
 * is built in below (DEFAULT_FEED_URL), so the editor and the daily Action work
 * with no setup; a "feedUrl" in json/instagram-drafts.json (editor → ⚙ Feed)
 * replaces it. It is not a secret: Behold feeds are made to be read by web pages.
 *
 * Two things read it, through the same code below:
 *   - jsonedit.html, "📅 Upcoming" → "🔄 Fetch from Instagram" (in the browser,
 *     like the Open Projector Google Sheet sync)
 *   - .github/workflows/instagram-drafts.yml, once a day (server-side, via
 *     dev-tools/fetch-instagram-drafts.js), so new posts are waiting as drafts
 *
 * New posts become drafts (status "new"); a person turns a draft into an event
 * or dismisses it. A post already in the drafts file, in any status, is never
 * added again, so dismissing is permanent.
 *
 * UMD: window.PCInstagramFeed in the browser, a module in Node. Uses
 * PCCaptionParser (if loaded) to flag which posts read like announcements.
 * ======================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./event-caption-parser.js'));
  } else {
    root.PCInstagramFeed = factory(root.PCCaptionParser);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Parser) {
  'use strict';
  var DEFAULT_FEED_URL = 'https://feeds.behold.so/VSPbrAynenmyMtBh6niA';

  var MAX_AGE_DAYS = 60;   // older posts are not drafted on first fetch
  var KEEP_DAYS = 60;      // promoted/dismissed drafts are pruned after this

  function str(v) { return v == null ? '' : String(v); }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function isoDay(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }

  /* Behold v2 ({ posts: [...] }), Behold v1 (a bare array) or Behold advanced
   * ({ media: [...] }) -> plain post objects. Unknown shapes give []. */
  function postsOf(feed) {
    if (Array.isArray(feed)) return feed;
    if (feed && Array.isArray(feed.posts)) return feed.posts;
    if (feed && Array.isArray(feed.media)) return feed.media;
    return [];
  }

  /* The best still image for a post: Behold's resized WebP (large, else any
   * size), else the raw image. Videos fall back to their thumbnail frame. */
  function imageOf(post) {
    var sizes = post.sizes || {};
    var pick = sizes.large || sizes.full || sizes.medium || sizes.small;
    if (pick && pick.mediaUrl) return str(pick.mediaUrl);
    if (post.mediaType === 'VIDEO') return str(post.thumbnailUrl);
    if (post.mediaType === 'CAROUSEL_ALBUM' && post.children && post.children[0]) return imageOf(post.children[0]);
    return str(post.mediaUrl);
  }

  /* Every picture in a post: each slide of a carousel, else the one image (a
   * video's cover). Used to choose the poster when posts are merged. */
  var MAX_IMAGES = 10;
  function imagesOf(post) {
    var list = post.mediaType === 'CAROUSEL_ALBUM' && Array.isArray(post.children) && post.children.length
      ? post.children.map(imageOf) : [imageOf(post)];
    var out = [];
    list.forEach(function (u) { if (u && out.indexOf(u) < 0 && out.length < MAX_IMAGES) out.push(u); });
    return out;
  }

  function normalisePermalink(url) {
    var m = /instagram\.com\/(?:[\w.]+\/)?(p|reel|tv)\/([\w-]+)/i.exec(str(url));
    return m ? 'https://www.instagram.com/' + m[1].toLowerCase() + '/' + m[2] + '/' : str(url);
  }

  /* One feed post -> one draft. `hint` is what the caption parser made of it,
   * so the drafts list can say "14 Jan" or "no date" before anyone opens it. */
  function draftFromPost(post, now) {
    var caption = str(post.caption);
    // A caption's "24 Nov" means the 24 Nov after the post went up, not after
    // today: read the year from the posting date.
    var parsed = Parser ? Parser.parse(caption, { now: postedDate(post) || now, url: post.permalink }) : null;
    var hint = { date: '', series: '', isEvent: false, past: false };
    if (parsed) {
      hint.date = parsed.start ? parsed.start.slice(0, 10) : '';
      hint.series = parsed.series;
      hint.isEvent = !!parsed.start;
      hint.past = !!hint.date && hint.date < isoDay(now);
    }
    return {
      id: 'ig-' + str(post.id),
      source: 'instagram-feed',
      igId: str(post.id),
      url: normalisePermalink(post.permalink),
      caption: caption,
      image: imageOf(post),
      images: imagesOf(post),
      imageAlt: str(post.altText),
      mediaType: str(post.mediaType),
      postedAt: str(post.timestamp),
      added: isoDay(now),
      status: 'new',
      hint: hint
    };
  }

  function postedDate(post) {
    // Behold timestamps look like "2020-09-04T22:27:19+0000"; add the colon
    // Date.parse wants in the offset.
    var t = Date.parse(str(post.timestamp).replace(/([+-]\d{2})(\d{2})$/, '$1:$2'));
    return isNaN(t) ? null : new Date(t);
  }

  /* Merge a fetched feed into the drafts file. Returns the new drafts file and
   * what changed. Never touches an existing draft's status. */
  function merge(draftsFile, feed, now) {
    now = now || new Date();
    var file = {
      feedUrl: str(draftsFile && draftsFile.feedUrl),
      lastFetched: draftsFile && draftsFile.lastFetched || '',
      drafts: ((draftsFile && draftsFile.drafts) || []).slice()
    };
    var seen = {};
    file.drafts.forEach(function (d) {
      if (d.igId) seen['id:' + d.igId] = true;
      if (d.url) seen['url:' + normalisePermalink(d.url)] = true;
    });
    var oldest = new Date(now.getTime() - MAX_AGE_DAYS * 864e5);
    var added = [], skipped = 0;
    postsOf(feed).forEach(function (post) {
      if (!post || !post.id) return;
      if (seen['id:' + post.id] || seen['url:' + normalisePermalink(post.permalink)]) { skipped++; return; }
      var when = postedDate(post);
      if (when && when < oldest) { skipped++; return; }
      var draft = draftFromPost(post, now);
      added.push(draft);
      seen['id:' + post.id] = true;
    });
    // Newest posts first, ahead of older drafts.
    added.sort(function (a, b) { return str(b.postedAt).localeCompare(str(a.postedAt)); });
    file.drafts = added.concat(file.drafts);
    file.drafts = prune(file.drafts, now);
    file.lastFetched = now.toISOString();
    return { file: file, added: added, skipped: skipped };
  }

  /* Drop finished drafts (promoted/dismissed) older than KEEP_DAYS, but keep
   * their ids as tombstones so a dismissed post is not drafted again while
   * the feed still lists it. */
  function prune(drafts, now) {
    var cutoff = isoDay(new Date(now.getTime() - KEEP_DAYS * 864e5));
    return drafts.map(function (d) {
      if (d.status === 'new' || str(d.added) >= cutoff) return d;
      return { id: d.id, igId: d.igId, url: d.url, added: d.added, status: d.status };
    });
  }

  function serialise(file) {
    var out = { feedUrl: file.feedUrl || '', lastFetched: file.lastFetched || '', drafts: file.drafts || [] };
    return JSON.stringify(out, null, 2) + '\n';
  }

  return {
    DEFAULT_FEED_URL: DEFAULT_FEED_URL,
    postsOf: postsOf,
    imageOf: imageOf,
    imagesOf: imagesOf,
    draftFromPost: draftFromPost,
    merge: merge,
    prune: prune,
    serialise: serialise,
    normalisePermalink: normalisePermalink,
    postedDate: postedDate
  };
});
