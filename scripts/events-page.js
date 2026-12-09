/* ===========================================================================
 * /events/ hub: renders "Next up", "Coming up", the series cards' next dates
 * and the Event structured data, from /scripts/events-data.js.
 * ======================================================================== */
(function () {
  'use strict';
  var E = window.PCEvents;
  if (!E) return;

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function safeUrl(u) {
    u = String(u || '').trim();
    return /^(https?:\/\/|\/)/i.test(u) ? u : '';
  }

  function tagsHTML(ev) {
    var out = '<span class="ev-tag ev-tag--' + esc(ev.series) + '">' + esc(ev.seriesTag) + '</span>';
    if (ev.series === 'one-off' && ev.kind && ev.kind !== 'Event') out += '<span class="ev-tag">' + esc(ev.kind) + '</span>';
    if (ev.status !== 'scheduled') out += '<span class="ev-tag ev-tag--status">' + esc(ev.status) + '</span>';
    if (ev.flag) out += '<span class="ev-tag ev-tag--flag">' + esc(ev.flag) + '</span>';
    return out;
  }

  function actionsHTML(ev, idx, small) {
    var sm = small ? ' ev-btn--sm' : '';
    var out = [];
    if (ev.status === 'cancelled') return '';
    if (safeUrl(ev.rsvpUrl)) {
      out.push('<a class="ev-btn ev-btn--solid' + sm + '" href="' + esc(safeUrl(ev.rsvpUrl)) +
        '" target="_blank" rel="noopener">' + esc(ev.rsvpLabel || 'RSVP') + ' ↗</a>');
    }
    (ev.links || []).forEach(function (l) {
      if (!safeUrl(l.url)) return;
      out.push('<a class="ev-btn' + sm + '" href="' + esc(safeUrl(l.url)) + '"' +
        (/^\//.test(l.url) ? '' : ' target="_blank" rel="noopener"') + '>' + esc(l.label) + ' ↗</a>');
    });
    out.push('<button class="ev-btn' + sm + '" type="button" data-ev-cal="' + idx +
      '" aria-label="Add ' + esc(ev.title) + ' to your calendar">+ Calendar</button>');
    if (!small && safeUrl(ev.instagramUrl)) {
      out.push('<a class="ev-btn' + sm + '" href="' + esc(safeUrl(ev.instagramUrl)) +
        '" target="_blank" rel="noopener">Instagram post ↗</a>');
    }
    if (!small && ev.seriesPage) {
      out.push('<a class="ev-btn' + sm + '" href="' + esc(ev.seriesPage) + '">About ' + esc(ev.seriesName) + ' →</a>');
    }
    return out.join('');
  }

  function whereHTML(ev) {
    if (!ev.venue && !ev.address) return '<p class="ev-where">Venue to be announced</p>';
    return '<p class="ev-where">' + esc(ev.venue || ev.address) +
      (ev.venue && ev.address ? '<span>' + esc(ev.address) + '</span>' : '') + '</p>';
  }

  function featuredHTML(ev, idx) {
    var d = E.dateParts(ev);
    var img = safeUrl(ev.image);
    return '<article class="ev-next" aria-label="' + esc(ev.title + ', ' + d.long) + '">' +
      (img ? '<div class="ev-next__media"><img src="' + esc(img) + '" alt="' + esc(ev.imageAlt) +
        '" fetchpriority="high" decoding="async"></div>' : '') +
      '<div class="ev-next__body">' +
        '<div class="ev-next__tags">' + tagsHTML(ev) + '</div>' +
        '<p class="ev-bigdate"><time datetime="' + esc(ev.start) + '">' + esc(d.day) + ' ' + esc(d.mon) +
          '</time><small>' + esc(d.year) + '</small></p>' +
        '<p class="ev-when">' + esc(d.long.split(' ')[0]) + ' · <span style="white-space:nowrap">' + esc(d.time) + '</span></p>' +
        '<h3>' + esc(ev.title) + '</h3>' +
        whereHTML(ev) +
        (ev.summary ? '<p class="ev-summary">' + esc(ev.summary) + '</p>' : '') +
        '<div class="ev-actions">' + actionsHTML(ev, idx, false) + '</div>' +
      '</div>' +
    '</article>';
  }

  function rowHTML(ev, idx) {
    var d = E.dateParts(ev);
    var href = ev.seriesPage || safeUrl(ev.rsvpUrl) || safeUrl((ev.links[0] || {}).url) || safeUrl(ev.instagramUrl);
    var ext = !ev.seriesPage && href ? ' target="_blank" rel="noopener"' : '';
    var title = href
      ? '<a class="ev-row__title" href="' + esc(href) + '"' + ext + '>' + esc(ev.title) + '</a>'
      : '<span class="ev-row__title">' + esc(ev.title) + '</span>';
    var where = ev.venue || ev.address || 'Venue TBA';
    return '<li class="ev-row' + (ev.status === 'cancelled' ? ' is-cancelled' : '') + '">' +
      '<time class="ev-row__date" datetime="' + esc(ev.start) + '">' +
        '<span class="ev-row__day">' + esc(d.day) + '</span>' +
        '<span class="ev-row__mon"><b>' + esc(d.mon) + '</b>' + esc(d.dow) + '</span>' +
      '</time>' +
      '<div class="ev-row__info">' + tagsHTML(ev) + title +
        '<span class="ev-row__meta">' + esc(d.time) + ' · ' + esc(where) + '</span></div>' +
      '<div class="ev-row__actions">' + actionsHTML(ev, idx, true) + '</div>' +
    '</li>';
  }

  function emptyHTML() {
    return '<div class="ev-empty"><p>Nothing announced right now. New dates go up on Instagram first.</p>' +
      '<a class="ev-btn" href="' + esc(E.INSTAGRAM) + '" target="_blank" rel="noopener">Follow @phreaking_collective ↗</a></div>';
  }

  function render(events) {
    var nextEl = document.getElementById('ev-next');
    var listEl = document.getElementById('ev-list');
    var listSection = document.getElementById('ev-list-section');

    var featured = E.featuredOf(events);
    nextEl.innerHTML = featured ? featuredHTML(featured, events.indexOf(featured)) : emptyHTML();

    var rest = events.filter(function (ev) { return ev !== featured; });
    listEl.innerHTML = rest.map(function (ev) { return rowHTML(ev, events.indexOf(ev)); }).join('');
    listSection.hidden = !rest.length;

    document.querySelectorAll('[data-series-next]').forEach(function (el) {
      var next = E.nextOf(events, el.getAttribute('data-series-next'));
      el.innerHTML = next
        ? 'Next: <b>' + esc(E.dateParts(next).dow + ' ' + E.dateParts(next).day + ' ' + E.dateParts(next).mon) + '</b>'
        : 'Next date to be announced';
    });

    var live = events.filter(function (ev) { return ev.status !== 'cancelled'; }).length;
    document.querySelectorAll('[data-ev-count]').forEach(function (el) {
      el.textContent = live ? String(live) : '';
    });

    document.addEventListener('click', function (e) {
      var btn = e.target.closest && e.target.closest('[data-ev-cal]');
      if (!btn || !window.PCCalendar) return;
      var ev = events[+btn.getAttribute('data-ev-cal')];
      if (!ev) return;
      window.PCCalendar.download({
        summary: ev.title,
        location: E.mapQuery(ev),
        start: ev.startAt,
        end: ev.endAt
      });
    });

    if (events.length) {
      var ld = document.createElement('script');
      ld.type = 'application/ld+json';
      ld.textContent = JSON.stringify({
        '@context': 'https://schema.org',
        '@graph': events.map(E.jsonLd)
      });
      document.head.appendChild(ld);
    }
  }

  E.load().then(render);
})();
