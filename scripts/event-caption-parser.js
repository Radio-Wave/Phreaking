/* ===========================================================================
 * Instagram caption -> draft event
 *
 * Used by jsonedit.html ("📅 Upcoming" → "From an Instagram post"). Someone
 * pastes an announcement caption (and the post link); this makes a best guess
 * at the series, title, date, times, venue and ticket link, and the editor
 * opens the normal event form pre-filled with it. Every field is a guess for a
 * person to check, never published as-is, so the rules favour leaving a field
 * blank over filling it with something confidently wrong.
 *
 * Built for the way Phreaking announcements are written, e.g.
 *   "OPEN PROJECTOR #13 -- 27.01.27"
 *   "Mixed Signals is back! Wednesday 14th January, 6-8pm"
 *   "📍 Social, Copeland Park SE15"
 *   "🎟 tickets: eventbrite.co.uk/e/…"
 *
 * UMD: window.PCCaptionParser in the browser, a module for the Node tests.
 * ======================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PCCaptionParser = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  var MONTH_RE = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
  var DAY_RE = '(\\d{1,2})(?:st|nd|rd|th)?';
  var TICKET_HOSTS = /(eventbrite|outr-connect|ra\.co|dice\.fm|partiful|lu\.ma|luma\.com|tickettailor|fatsoma|skiddle|humanitix|eventbrite\.co\.uk|forms\.gle|docs\.google\.com\/forms|tally\.so)/i;
  var KINDS = [
    [/\bworkshops?\b/i, 'Workshop'],
    [/\b(talks?|panel|lecture|in conversation)\b/i, 'Talk'],
    [/\b(screenings?|film night|films?)\b/i, 'Screening'],
    [/\b(performances?|live set|algorave|gig)\b/i, 'Performance'],
    [/\b(exhibition|private view|opening night|show opens)\b/i, 'Exhibition'],
    [/\b(party|social|drinks|hangout)\b/i, 'Social']
  ];

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function monthIndex(word) {
    return MONTHS.indexOf(String(word).slice(0, 3).toLowerCase());
  }

  function fullYear(y) {
    y = +y;
    return y < 100 ? 2000 + y : y;
  }

  function validDate(y, m, d) {
    var x = new Date(y, m, d);
    return x.getFullYear() === y && x.getMonth() === m && x.getDate() === d;
  }

  /* With no year in the caption, take the soonest matching date that has not
   * passed: an announcement is about something coming up. */
  function inferYear(m, d, now) {
    var y = now.getFullYear();
    var yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    var candidate = new Date(y, m, d);
    if (candidate < yesterday) y += 1;
    return y;
  }

  /* Strip emoji and decorative symbols so "📍Social" reads as "Social". */
  function stripSymbols(s) {
    return String(s)
      .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}\u{20E3}]/gu, '')
      .replace(/^[\s\-–—*•>|:]+/, '')
      .trim();
  }

  function findDate(text, now) {
    var m;
    // ISO: 2027-01-26
    m = /\b(20\d{2})-(\d{2})-(\d{2})\b/.exec(text);
    if (m && validDate(+m[1], +m[2] - 1, +m[3])) return { y: +m[1], m: +m[2] - 1, d: +m[3], how: 'iso' };

    // UK numeric: 27.01.27, 27/01/2027, 27-1-27
    m = /\b(\d{1,2})[./-](\d{1,2})[./-](\d{2}|\d{4})\b/.exec(text);
    if (m && validDate(fullYear(m[3]), +m[2] - 1, +m[1])) {
      return { y: fullYear(m[3]), m: +m[2] - 1, d: +m[1], how: 'numeric' };
    }

    // "14th January 2027", "Wed 14 Jan", "14 jan"
    m = new RegExp('\\b' + DAY_RE + '\\s+(?:of\\s+)?' + MONTH_RE + '\\b(?:,?\\s+(20\\d{2}))?', 'i').exec(text);
    if (m) {
      var mi = monthIndex(m[2]), d = +m[1];
      var y = m[3] ? +m[3] : inferYear(mi, d, now);
      if (validDate(y, mi, d)) return { y: y, m: mi, d: d, how: 'words' };
    }

    // "January 14th, 2027", "Jan 14"
    m = new RegExp('\\b' + MONTH_RE + '\\s+' + DAY_RE + '\\b(?:,?\\s+(20\\d{2}))?', 'i').exec(text);
    if (m) {
      var mi2 = monthIndex(m[1]), d2 = +m[2];
      var y2 = m[3] ? +m[3] : inferYear(mi2, d2, now);
      if (validDate(y2, mi2, d2)) return { y: y2, m: mi2, d: d2, how: 'words' };
    }

    // Short numeric with no year: "27/01" (only with a slash, so "18.00" stays a time)
    m = /\b(\d{1,2})\/(\d{1,2})\b(?!\/)/.exec(text);
    if (m) {
      var mi3 = +m[2] - 1, d3 = +m[1];
      if (mi3 >= 0 && mi3 < 12) {
        var y3 = inferYear(mi3, d3, now);
        if (validDate(y3, mi3, d3)) return { y: y3, m: mi3, d: d3, how: 'numeric-short' };
      }
    }
    return null;
  }

  /* "18:00", "18.00", "6pm", "6:30pm", "6" (with a meridiem borrowed from the
   * other end of a range) -> "HH:MM", or '' if it does not read as a time. */
  function toClock(h, mi, mer, fallbackMer) {
    h = +h; mi = mi == null || mi === '' ? 0 : +mi;
    mer = (mer || fallbackMer || '').toLowerCase();
    if (mer === 'pm' && h < 12) h += 12;
    if (mer === 'am' && h === 12) h = 0;
    if (!mer && h >= 1 && h <= 9) h += 12; // a bare "6" at an evening event means 18:00
    if (h > 23 || mi > 59) return '';
    return pad2(h) + ':' + pad2(mi);
  }

  function findTimes(text) {
    var T = '(\\d{1,2})(?:[:.](\\d{2}))?\\s*(am|pm)?';
    // A range: "18:00 - 21:00", "6-9pm", "6pm–9pm", "18.00 till 21.00"
    var range = new RegExp('\\b' + T + '\\s*(?:-|–|—|to|till|until)\\s*' + T + '\\b', 'i');
    var m;
    var source = text;
    while ((m = range.exec(source))) {
      // A range needs a colon/dot or an am/pm somewhere, so "27-1-27" or "2-3 people" is not a time.
      var looksLikeTime = m[2] != null || m[3] || m[5] != null || m[6];
      if (looksLikeTime) {
        var start = toClock(m[1], m[2], m[3], m[6]);
        var end = toClock(m[4], m[5], m[6], m[3]);
        if (start && end) return { start: start, end: end };
      }
      source = source.slice(m.index + 1);
    }
    // A single time: "from 7pm", "doors 19:00"
    m = /\b(\d{1,2})[:.](\d{2})\s*(am|pm)?\b|\b(\d{1,2})\s*(am|pm)\b/i.exec(text);
    if (m) {
      var single = m[1] != null ? toClock(m[1], m[2], m[3]) : toClock(m[4], 0, m[5]);
      if (single) return { start: single, end: '' };
    }
    return null;
  }

  function findSeries(text) {
    if (/open[\s_-]*projector/i.test(text)) return 'open-projector';
    if (/mixed[\s_-]*signals/i.test(text)) return 'mixed-signals';
    return 'one-off';
  }

  function findNumber(text, series) {
    var word = series === 'open-projector' ? 'open[\\s_-]*projector' : 'mixed[\\s_-]*signals';
    var m = new RegExp(word + '\\s*(?:#|no\\.?\\s*|vol\\.?\\s*)\\s*(\\d{1,3})\\b', 'i').exec(text);
    return m ? m[1] : '';
  }

  function findUrls(text) {
    var re = /\b((?:https?:\/\/)?(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:\/[^\s)<>"']*)?)/gi;
    var out = [], m;
    while ((m = re.exec(text))) {
      var u = m[1].replace(/[.,;:!?]+$/, '');
      // Plain words with a dot ("Copeland.Park") are not links: needs a known TLD shape.
      if (!/\.(co\.uk|com|co|fm|ma|so|gle|org|net|io|uk|link|ly|art)(\/|$)/i.test(u)) continue;
      out.push(/^https?:/i.test(u) ? u : 'https://' + u);
    }
    return out;
  }

  function findVenue(lines) {
    for (var i = 0; i < lines.length; i++) {
      var raw = lines[i];
      var m = /^\s*(?:📍|🗺️?|🏠|📌)\s*(.+)$/u.exec(raw) ||
        /^\s*(?:location|venue|where|address)\s*[:\-–]\s*(.+)$/i.exec(stripSymbols(raw));
      if (m) {
        var v = stripSymbols(m[1]);
        if (v) {
          // Venue often continues on the next line ("Social, Copeland Park" / "SE15 3SN").
          var next = lines[i + 1] ? stripSymbols(lines[i + 1]) : '';
          var address = '';
          if (next && /\b[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}\b/i.test(next) && next.length < 80) address = next;
          return { venue: v, address: address };
        }
      }
    }
    return null;
  }

  function findKind(text, series) {
    if (series === 'open-projector') return 'Meetup';
    if (series === 'mixed-signals') return 'Workshop';
    for (var i = 0; i < KINDS.length; i++) if (KINDS[i][0].test(text)) return KINDS[i][1];
    return 'Event';
  }

  /* First meaningful line, for a one-off's title. */
  function findTitle(lines) {
    for (var i = 0; i < lines.length; i++) {
      var t = stripSymbols(lines[i]).replace(/#[A-Za-z]\w*/g, '').replace(/\s{2,}/g, ' ').trim();
      if (t.length >= 3 && !/^(link in bio|save the date|tickets?|rsvp)/i.test(t)) {
        // Drop a trailing date/separator: "Glitch Workshop -- 14.01.27"
        t = t.replace(/\s*(?:--|—|–|\|)\s*[\d./-]+\s*$/, '').trim();
        return t.length > 90 ? t.slice(0, 87).trim() + '…' : t;
      }
    }
    return '';
  }

  function cleanSummary(caption) {
    return String(caption)
      .split(/\r?\n/)
      .map(function (l) { return l.replace(/(^|\s)#[A-Za-z]\w*/g, '').trim(); })
      .filter(function (l) { return l && !/^[.\s·•]+$/.test(l); })
      .join('\n')
      .slice(0, 800)
      .trim();
  }

  /* Normalise an Instagram link to https://www.instagram.com/p/<code>/ */
  function normaliseInstagramUrl(url) {
    var m = /instagram\.com\/(?:[\w.]+\/)?(p|reel|tv)\/([\w-]+)/i.exec(String(url || ''));
    return m ? 'https://www.instagram.com/' + m[1].toLowerCase() + '/' + m[2] + '/' : '';
  }

  /* caption -> { series, title, kind, start, end, venue, address, rsvpUrl,
   *   summary, instagramUrl, notes[] } where start/end are "YYYY-MM-DDTHH:MM"
   *   (or "" when not found) and notes lists what could not be read. */
  function parse(caption, opts) {
    opts = opts || {};
    var now = opts.now || new Date();
    var text = String(caption || '');
    var flat = text.replace(/\s+/g, ' ');
    var lines = text.split(/\r?\n/).filter(function (l) { return l.trim(); });
    var notes = [];

    var series = findSeries(flat);
    var number = series === 'one-off' ? '' : findNumber(flat, series);
    var seriesName = series === 'open-projector' ? 'Open Projector'
      : series === 'mixed-signals' ? 'Mixed Signals' : '';
    var title = seriesName ? seriesName + (number ? ' #' + number : '') : findTitle(lines);

    var date = findDate(flat, now);
    var times = findTimes(flat.replace(/\b\d{1,2}[./-]\d{1,2}[./-]\d{2,4}\b/g, ' '));
    var start = '', end = '';
    if (date) {
      var day = date.y + '-' + pad2(date.m + 1) + '-' + pad2(date.d);
      start = times ? day + 'T' + times.start : day;
      end = times && times.end ? day + 'T' + times.end : '';
    } else {
      notes.push('No date found: set it by hand.');
    }
    if (date && !times) notes.push('No time found: the series default is used.');

    var venue = findVenue(lines);
    if (!venue && series === 'one-off') notes.push('No venue found.');

    var urls = findUrls(text).filter(function (u) { return !/instagram\.com/i.test(u); });
    var rsvp = urls.filter(function (u) { return TICKET_HOSTS.test(u); })[0] || '';
    var links = urls.filter(function (u) { return u !== rsvp; }).slice(0, 4)
      .map(function (u) { return { label: '', url: u }; });
    if (!rsvp && /link in bio/i.test(flat)) notes.push('The post says "link in bio": paste that link into "Ticket / RSVP link" or "More links".');

    var igUrl = normaliseInstagramUrl(opts.url);
    var flagMatch = /\b(special edition)\b/i.exec(text) ||
      /\b(with [A-Z][\w&' -]{2,40}?)(?=[.,!\n]|$)/m.exec(text);

    return {
      series: series,
      title: title,
      kind: findKind(flat, series),
      flag: flagMatch ? flagMatch[1].trim().replace(/^special edition$/i, 'Special edition') : '',
      start: start,
      end: end,
      venue: venue ? venue.venue : '',
      address: venue ? venue.address : '',
      rsvpUrl: rsvp,
      links: links,
      summary: cleanSummary(text),
      instagramUrl: igUrl,
      notes: notes
    };
  }

  return {
    parse: parse,
    normaliseInstagramUrl: normaliseInstagramUrl,
    // exposed for tests
    _findDate: findDate,
    _findTimes: findTimes
  };
});
