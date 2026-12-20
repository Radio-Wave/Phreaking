/* ===========================================================================
 * Upcoming events: shared data layer
 *
 * One source for every "what's next" surface on the site:
 *   /events/           the full upcoming list (scripts/events-page.js)
 *   /mixed-signals/    "Next Mixed Signals event" block (scripts/series-next.js)
 *   /open-projector/   "Next Open Projector event" block (scripts/series-next.js)
 *
 * Data lives in /json/upcoming-events.json and is edited from jsonedit.html
 * ("📅 Upcoming"). Each entry only needs a series, a title and a start; anything
 * left blank is filled from the series defaults below (venue, address, times,
 * RSVP link, poster), so a regular session is three fields to announce.
 *
 * Upcoming vs past is worked out from the date, never stored: an event drops off
 * every page as soon as it has finished. Moving it into the Past Events archive
 * stays a deliberate step in the editor, because an archive card wants photos.
 *
 * Open Projector also has a standing schedule (last Tuesday of the month), so
 * those sessions are generated here and need no entry at all. An entry for
 * Open Projector in a given month (a special edition, a moved date, or one
 * marked "cancelled") replaces that month's generated session.
 *
 * Dates are written as London wall-clock time, "2027-01-26T18:00", with no
 * offset. They are displayed exactly as written whatever the visitor's own time
 * zone, and given the correct GMT/BST offset in the structured data.
 *
 * UMD: works as a browser global (window.PCEvents) and as a Node module (the
 * tests in /dev-tools load it directly).
 * ======================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PCEvents = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var TIMEZONE = 'Europe/London';
  var SITE = 'https://phreaking.co.uk';
  var INSTAGRAM = 'https://www.instagram.com/phreaking_collective/';
  var DATA_URL = '/json/upcoming-events.json';
  var DISCORD = 'https://discord.gg/yf54qCdnHY';
  var ONLINE_VENUE = 'Online on Discord';

  /* Series defaults. Anything an entry leaves blank comes from here. */
  var SERIES = {
    'open-projector': {
      name: 'Open Projector',
      tag: 'Open Projector',
      kind: 'Meetup',
      page: '/open-projector/',
      blurb: 'Monthly show and tell for computational artists. Last Tuesday of the month.',
      venue: 'Social, Copeland Park',
      address: 'Unit 10, Copeland Park, 133 Copeland Road, London SE15 3SN',
      startTime: '18:00',
      endTime: '21:00',
      rsvpUrl: 'https://share.outr-connect.com/share?pageName=eventDetail&eventId=6b1c073157dadecb19ac5933',
      rsvpLabel: 'Book tickets',
      image: '/assets/OpenProj/OpenProjectorGeneralWeb.jpeg',
      imageAlt: 'Open Projector, the monthly meetup for computational artists',
      recurring: 'last-tuesday'
    },
    'mixed-signals': {
      name: 'Mixed Signals',
      tag: 'Mixed Signals',
      kind: 'Workshop',
      page: '/mixed-signals/',
      blurb: 'Monthly computational art jam: a random material, process and subject, against the clock.',
      venue: '',
      address: '',
      startTime: '18:00',
      endTime: '20:00',
      rsvpUrl: '',
      rsvpLabel: 'Sign up',
      image: '/assets/MixedSignals/Mixed-Signals-Poster-general-homepage.webp',
      imageAlt: 'Mixed Signals, a monthly computational art jam',
      recurring: null
    },
    'one-off': {
      name: 'Event',
      tag: 'One-off',
      kind: 'Event',
      page: '',
      blurb: '',
      venue: '',
      address: '',
      startTime: '18:00',
      endTime: '',
      rsvpUrl: '',
      rsvpLabel: 'Tickets',
      image: '',
      imageAlt: '',
      recurring: null
    }
  };
  var SERIES_KEYS = Object.keys(SERIES);
  var DEFAULT_LENGTH_HOURS = 3;
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
    'August', 'September', 'October', 'November', 'December'];
  var DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function str(v) { return v == null ? '' : String(v).trim(); }

  /* "2027-01-26T18:00" / "2027-01-26 18:00" / "2027-01-26" -> local Date, or null. */
  function parseLocal(value, fallbackTime) {
    var m = /^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{1,2}):(\d{2}))?/.exec(str(value));
    if (!m) return null;
    var hh = m[4], mi = m[5];
    if (hh == null) {
      var t = /^(\d{1,2}):(\d{2})$/.exec(str(fallbackTime));
      hh = t ? t[1] : '0'; mi = t ? t[2] : '0';
    }
    var d = new Date(+m[1], +m[2] - 1, +m[3], +hh, +mi, 0, 0);
    // Reject rollovers such as 2027-02-31.
    if (d.getMonth() !== +m[2] - 1 || d.getDate() !== +m[3]) return null;
    return d;
  }

  function isoLocal(d) {
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) +
      'T' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function clock(d) { return pad2(d.getHours()) + ':' + pad2(d.getMinutes()); }

  function ordinal(n) {
    if (n > 3 && n < 21) return n + 'th';
    return n + ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th');
  }

  function monthKey(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1); }

  /* Last Tuesday of a month (monthIndex is 0-based and may overflow). */
  function lastTuesday(year, monthIndex) {
    var day = new Date(year, monthIndex + 1, 0);
    day.setDate(day.getDate() - ((day.getDay() - 2 + 7) % 7));
    return day;
  }

  /* London's UTC offset at a wall-clock moment, as "+00:00" or "+01:00".
   * UK rule: BST from 01:00 UTC on the last Sunday of March to 01:00 UTC on the
   * last Sunday of October. Worked out directly rather than through Intl so it is
   * the same in every browser and in Node. */
  function londonOffset(d) {
    var y = d.getFullYear();
    function lastSunday(month) {
      var x = new Date(y, month + 1, 0);
      return x.getDate() - x.getDay();
    }
    var t = Date.UTC(y, d.getMonth(), d.getDate(), d.getHours(), d.getMinutes());
    var bstStart = Date.UTC(y, 2, lastSunday(2), 1, 0);
    var bstEnd = Date.UTC(y, 9, lastSunday(9), 1, 0);
    return (t >= bstStart && t < bstEnd) ? '+01:00' : '+00:00';
  }

  function slugify(s) {
    return str(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  }

  /* Extra links: [{label, url}] -> only http(s) or site-relative URLs, at most
   * MAX_LINKS, labelled with the host name when no label was given. */
  var MAX_LINKS = 4;
  function linkLabel(url) {
    var m = /^https?:\/\/(?:www\.)?([^\/?#]+)/i.exec(url);
    return m ? m[1] : 'More info';
  }
  function normaliseLinks(list) {
    if (!Array.isArray(list)) return [];
    var out = [];
    list.forEach(function (l) {
      var url = str(l && l.url);
      if (!/^(https?:\/\/|\/)/i.test(url) || out.length >= MAX_LINKS) return;
      out.push({ label: str(l.label) || linkLabel(url), url: url });
    });
    return out;
  }

  /* Raw JSON entry -> normalised event with series defaults applied. Returns null
   * for an entry that cannot be placed in time. */
  function normalise(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var seriesKey = SERIES[raw.series] ? raw.series : 'one-off';
    var s = SERIES[seriesKey];
    var startAt = parseLocal(raw.start, s.startTime);
    if (!startAt) return null;
    var startDay = str(raw.start).slice(0, 10);
    // end may be a full "2027-01-26T21:00" or just "21:00" on the same day;
    // blank falls back to the series' usual finishing time.
    var endAt = parseLocal(raw.end) ||
      parseLocal(startDay, /^\d{1,2}:\d{2}$/.test(str(raw.end)) ? str(raw.end) : s.endTime || '-');
    if (!endAt || endAt <= startAt) {
      endAt = new Date(startAt.getTime() + DEFAULT_LENGTH_HOURS * 3600e3);
    }
    var status = str(raw.status).toLowerCase();
    if (status !== 'cancelled' && status !== 'postponed') status = 'scheduled';
    var title = str(raw.title) || s.name;
    // An online session: no venue, no map, a join link (our Discord by default).
    var online = raw.online === true || raw.online === 'true';
    var onlineUrl = online ? (str(raw.onlineUrl) || DISCORD) : '';
    return {
      id: str(raw.id) || (seriesKey + '-' + isoLocal(startAt).slice(0, 10) + (seriesKey === 'one-off' ? '-' + slugify(title) : '')),
      series: seriesKey,
      seriesName: s.name,
      seriesTag: s.tag,
      seriesPage: s.page,
      title: title,
      kind: str(raw.kind) || s.kind,
      flag: str(raw.flag),
      summary: str(raw.summary) || s.blurb,
      venue: str(raw.venue) || (online ? ONLINE_VENUE : s.venue),
      address: online ? '' : (str(raw.address) || (str(raw.venue) ? '' : s.address)),
      online: online,
      onlineUrl: onlineUrl,
      // noTickets: this one has no booking (e.g. an online session OUTR can't list).
      rsvpUrl: (raw.noTickets === true || raw.noTickets === 'true') ? '' : (str(raw.rsvpUrl) || s.rsvpUrl),
      rsvpLabel: str(raw.rsvpLabel) || s.rsvpLabel,
      links: withJoinLink(normaliseLinks(raw.links), onlineUrl),
      image: str(raw.image) || s.image,
      imageAlt: str(raw.imageAlt) || (str(raw.image) ? title : s.imageAlt),
      instagramUrl: str(raw.instagramUrl),
      status: status,
      featured: raw.featured === true,
      generated: raw.generated === true,
      startAt: startAt,
      endAt: endAt,
      start: isoLocal(startAt),
      end: isoLocal(endAt)
    };
  }

  /* Online events get a "Join on Discord" button unless one is already listed. */
  function withJoinLink(links, url) {
    if (!url || links.some(function (l) { return l.url === url; })) return links;
    return links.concat([{ label: url === DISCORD ? 'Join on Discord' : 'Join online', url: url }]);
  }

  /* Generated sessions for series with a standing schedule, from `now` forward. */
  function recurring(now, months) {
    var out = [];
    SERIES_KEYS.forEach(function (key) {
      var s = SERIES[key];
      if (s.recurring !== 'last-tuesday') return;
      for (var i = 0; i <= months; i++) {
        var day = lastTuesday(now.getFullYear(), now.getMonth() + i);
        var date = isoLocal(day).slice(0, 10);
        out.push({
          id: key + '-' + date,
          series: key,
          start: date + 'T' + s.startTime,
          end: date + 'T' + s.endTime,
          generated: true
        });
      }
    });
    return out;
  }

  /* Raw JSON (the whole upcoming-events.json object) -> sorted upcoming events.
   * opts.horizonMonths: how far ahead to generate standing sessions (default 3).
   * opts.includePast: keep finished events (the editor uses this). */
  function build(data, now, opts) {
    now = now || new Date();
    opts = opts || {};
    var horizon = opts.horizonMonths == null ? 3 : opts.horizonMonths;
    var entries = ((data && data.events) || []).filter(function (e) {
      return e && e.visible !== false;
    });
    var events = entries.map(normalise).filter(Boolean);

    // A hand-made entry for a recurring series takes over that month's slot.
    var claimed = {};
    events.forEach(function (ev) {
      if (SERIES[ev.series].recurring) claimed[ev.series + '|' + monthKey(ev.startAt)] = true;
    });
    recurring(now, horizon).map(normalise).forEach(function (ev) {
      if (ev && !claimed[ev.series + '|' + monthKey(ev.startAt)]) events.push(ev);
    });

    if (!opts.includePast) {
      events = events.filter(function (ev) { return ev.endAt >= now; });
    }
    events.sort(function (a, b) { return a.startAt - b.startAt || (a.title < b.title ? -1 : 1); });
    return events;
  }

  /* The next event that is actually happening (cancelled ones are skipped). */
  function nextOf(events, series) {
    for (var i = 0; i < events.length; i++) {
      var ev = events[i];
      if (series && ev.series !== series) continue;
      if (ev.status === 'cancelled') continue;
      return ev;
    }
    return null;
  }

  /* The event to feature at the top of /events/: the earliest one marked
   * featured, else the earliest that is not cancelled. */
  function featuredOf(events) {
    var live = events.filter(function (ev) { return ev.status !== 'cancelled'; });
    for (var i = 0; i < live.length; i++) if (live[i].featured) return live[i];
    return live[0] || null;
  }

  function dateParts(ev) {
    var s = ev.startAt, e = ev.endAt;
    var multiDay = monthKey(s) + s.getDate() !== monthKey(e) + e.getDate() &&
      (e - s) > 24 * 3600e3;
    return {
      dow: DAYS[s.getDay()].slice(0, 3).toUpperCase(),
      day: String(s.getDate()),
      mon: MONTHS[s.getMonth()].slice(0, 3).toUpperCase(),
      year: String(s.getFullYear()),
      long: DAYS[s.getDay()] + ' ' + ordinal(s.getDate()) + ' ' + MONTHS[s.getMonth()] + ' ' + s.getFullYear(),
      short: ordinal(s.getDate()) + ' ' + MONTHS[s.getMonth()] + ' ' + s.getFullYear(),
      time: multiDay
        ? 'until ' + ordinal(e.getDate()) + ' ' + MONTHS[e.getMonth()]
        : clock(s) + '–' + clock(e),
      startClock: clock(s),
      endClock: clock(e)
    };
  }

  function absUrl(p) {
    p = str(p);
    if (!p) return '';
    if (/^https?:\/\//i.test(p)) return p;
    return SITE + (p.charAt(0) === '/' ? '' : '/') + p;
  }

  function mapQuery(ev) {
    if (ev.online) return '';
    return [ev.venue, ev.address].filter(Boolean).join(', ');
  }

  /* schema.org Event for one upcoming event. */
  function jsonLd(ev) {
    var STATUS = {
      scheduled: 'https://schema.org/EventScheduled',
      cancelled: 'https://schema.org/EventCancelled',
      postponed: 'https://schema.org/EventPostponed'
    };
    var TYPES = {
      Workshop: 'EducationEvent', Talk: 'EducationEvent', Performance: 'PerformanceEvent',
      Screening: 'ScreeningEvent', Exhibition: 'ExhibitionEvent', Social: 'SocialEvent',
      Meetup: 'SocialEvent'
    };
    var node = {
      '@type': TYPES[ev.kind] || 'Event',
      '@id': SITE + '/events/#' + ev.id,
      name: ev.title + (ev.series !== 'one-off' && ev.title.indexOf(ev.seriesName) === -1 ? ' (' + ev.seriesName + ')' : ''),
      startDate: ev.start + ':00' + londonOffset(ev.startAt),
      endDate: ev.end + ':00' + londonOffset(ev.endAt),
      eventStatus: STATUS[ev.status],
      eventAttendanceMode: ev.online ? 'https://schema.org/OnlineEventAttendanceMode' : 'https://schema.org/OfflineEventAttendanceMode',
      organizer: { '@id': SITE + '/#phreaking' },
      url: absUrl(ev.seriesPage) || SITE + '/events/'
    };
    if (ev.summary) node.description = ev.summary;
    if (ev.image) node.image = [absUrl(ev.image)];
    if (ev.online) {
      node.location = { '@type': 'VirtualLocation', url: ev.onlineUrl };
    } else if (ev.venue || ev.address) {
      node.location = { '@type': 'Place', name: ev.venue || ev.address };
      if (ev.address) node.location.address = ev.address;
    }
    if (ev.rsvpUrl) {
      node.offers = { '@type': 'Offer', url: ev.rsvpUrl, availability: 'https://schema.org/InStock' };
    }
    return node;
  }

  function load(url, now, opts) {
    return fetch(url || DATA_URL, { cache: 'no-cache' })
      .then(function (r) {
        if (!r.ok) throw new Error('upcoming-events.json: ' + r.status);
        return r.json();
      })
      .catch(function (err) {
        // A missing or broken data file must not take the standing schedule
        // down with it: fall back to the generated sessions alone.
        if (typeof console !== 'undefined') console.warn(err);
        return { events: [] };
      })
      .then(function (data) { return build(data, now, opts); });
  }

  return {
    TIMEZONE: TIMEZONE,
    SITE: SITE,
    INSTAGRAM: INSTAGRAM,
    DISCORD: DISCORD,
    DATA_URL: DATA_URL,
    SERIES: SERIES,
    SERIES_KEYS: SERIES_KEYS,
    parseLocal: parseLocal,
    isoLocal: isoLocal,
    lastTuesday: lastTuesday,
    londonOffset: londonOffset,
    slugify: slugify,
    normalise: normalise,
    normaliseLinks: normaliseLinks,
    linkLabel: linkLabel,
    MAX_LINKS: MAX_LINKS,
    recurring: recurring,
    build: build,
    nextOf: nextOf,
    featuredOf: featuredOf,
    dateParts: dateParts,
    mapQuery: mapQuery,
    absUrl: absUrl,
    jsonLd: jsonLd,
    load: load
  };
});
