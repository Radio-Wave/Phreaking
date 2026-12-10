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
    out.push('<a class="ev-btn' + sm + '" href="/calendar/" aria-label="Add Phreaking events to your calendar">+ Calendar</a>');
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

  /* <div id="ev-next" data-more="/events/"> (the homepage) adds an
   * "All upcoming events" button to the card's own buttons. */
  function moreHTML() {
    var el = document.getElementById('ev-next');
    var href = el && safeUrl(el.getAttribute('data-more'));
    return href ? '<a class="ev-btn" href="' + esc(href) + '">All upcoming events →</a>' : '';
  }

  function featuredHTML(ev, idx) {
    var d = E.dateParts(ev);
    var img = safeUrl(ev.image);
    return '<article class="ev-next" data-ev-open="' + esc(ev.id) + '" aria-label="' + esc(ev.title + ', ' + d.long) + '">' +
      (img ? '<a class="ev-next__media" href="#' + esc(ev.id) + '" aria-label="Open ' + esc(ev.title) + '"><img src="' + esc(img) + '" alt="' + esc(ev.imageAlt) +
        '" fetchpriority="high" decoding="async"></a>' : '') +
      '<div class="ev-next__body">' +
        '<div class="ev-next__tags">' + tagsHTML(ev) + '</div>' +
        '<p class="ev-bigdate"><time datetime="' + esc(ev.start) + '">' + esc(d.day) + ' ' + esc(d.mon) +
          '</time><small>' + esc(d.year) + '</small></p>' +
        '<p class="ev-when">' + esc(d.long.split(' ')[0]) + ' · <span style="white-space:nowrap">' + esc(d.time) + '</span></p>' +
        '<h3><a class="ev-open" href="#' + esc(ev.id) + '">' + esc(ev.title) + '</a></h3>' +
        whereHTML(ev) +
        (ev.summary ? '<p class="ev-summary">' + esc(ev.summary) + '</p>' : '') +
        '<div class="ev-actions">' + actionsHTML(ev, idx, false) + moreHTML() + '</div>' +
      '</div>' +
    '</article>';
  }

  function rowHTML(ev, idx) {
    var d = E.dateParts(ev);
    // The title opens the event's card, which has its own link to share.
    var title = '<a class="ev-row__title" href="#' + esc(ev.id) + '">' + esc(ev.title) + '</a>';
    var where = ev.venue || ev.address || 'Venue TBA';
    return '<li class="ev-row' + (ev.status === 'cancelled' ? ' is-cancelled' : '') + '" data-ev-open="' + esc(ev.id) + '">' +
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
      '<a class="ev-btn" href="' + esc(E.INSTAGRAM) + '" target="_blank" rel="noopener">Follow @phreaking_collective ↗</a> ' + moreHTML() + '</div>';
  }

  /* Size the poster column so the whole poster, at its own aspect ratio,
   * is as tall as the text beside it: a wider column means narrower text,
   * which runs taller, so it settles over a few passes. The column stays
   * between 30% and 62% of the card. Stacked (narrow) cards are left to CSS. */
  function fitPoster(card) {
    var img = card && card.querySelector('.ev-next__media img');
    var body = card && card.querySelector('.ev-next__body');
    if (!img || !body) return;
    function fit() {
      if (!img.naturalWidth) return;
      card.style.gridTemplateColumns = '';
      var cols = getComputedStyle(card).gridTemplateColumns.split(' ');
      if (cols.length < 2) return;                       // stacked layout
      var ratio = img.naturalWidth / img.naturalHeight;
      var total = card.clientWidth;
      var w = parseFloat(cols[0]);
      for (var i = 0; i < 6; i++) {
        var next = Math.max(total * 0.3, Math.min(total * 0.62, body.offsetHeight * ratio));
        if (Math.abs(next - w) < 2) break;
        w = next;
        card.style.gridTemplateColumns = Math.round(w) + 'px 1fr';
      }
    }
    if (img.complete) fit(); else img.addEventListener('load', fit);
    var t;
    window.addEventListener('resize', function () { clearTimeout(t); t = setTimeout(fit, 100); });
  }

  function render(events) {
    var nextEl = document.getElementById('ev-next');
    var listEl = document.getElementById('ev-list');
    var listSection = document.getElementById('ev-list-section');

    var featured = E.featuredOf(events);
    if (nextEl) nextEl.innerHTML = featured ? featuredHTML(featured, events.indexOf(featured)) : emptyHTML();
    if (nextEl) fitPoster(nextEl.querySelector('.ev-next'));

    // The homepage shows only "Next up"; /events/ also has the full list.
    var rest = events.filter(function (ev) { return ev !== featured; });
    if (listEl) listEl.innerHTML = rest.map(function (ev) { return rowHTML(ev, events.indexOf(ev)); }).join('');
    if (listSection) listSection.hidden = !rest.length;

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

    if (events.length && listEl) {
      var ld = document.createElement('script');
      ld.type = 'application/ld+json';
      ld.textContent = JSON.stringify({
        '@context': 'https://schema.org',
        '@graph': events.map(E.jsonLd)
      });
      document.head.appendChild(ld);
    }
  }

  /* ── Event cards ──────────────────────────────────────────────────────
   * Every event opens as a card with a link of its own (/events/#<id>).
   * Finished events still open from an old link, with a note saying so. */
  var KIND_TYPE = { Workshop: 'Workshop', Talk: 'Talk', Performance: 'Performance', Screening: 'Screening' };

  function cardItem(ev, now) {
    var d = E.dateParts(ev);
    var finished = ev.endAt < now;
    var buttons = [];
    if (ev.status !== 'cancelled' && !finished) {
      if (safeUrl(ev.rsvpUrl)) buttons.push({ label: (ev.rsvpLabel || 'RSVP') + ' ↗', url: ev.rsvpUrl, primary: true });
      (ev.links || []).forEach(function (l) { buttons.push({ label: l.label + ' ↗', url: l.url }); });
      buttons.push({ label: '+ Calendar', url: '/calendar/' });
    }
    if (safeUrl(ev.instagramUrl)) buttons.push({ label: 'Instagram post ↗', url: ev.instagramUrl });
    if (ev.seriesPage) buttons.push({ label: 'About ' + ev.seriesName + ' →', url: ev.seriesPage });
    var notice = '';
    if (finished) notice = 'This event has finished. Photos from past events are in the <a href="/past-events/">archive</a>.';
    else if (ev.status === 'cancelled') notice = 'This session is cancelled.';
    else if (ev.status === 'postponed') notice = 'This event is postponed: a new date will be announced.';
    var query = E.mapQuery(ev);
    return {
      slug: ev.id,
      title: ev.title,
      type: KIND_TYPE[ev.kind] || 'Event',
      labels: [ev.seriesTag, ev.series === 'one-off' && ev.kind !== 'Event' ? ev.kind : '', ev.flag],
      day: d.long,
      time: d.time,
      notice: notice,
      images: safeUrl(ev.image) ? [{ src: ev.image, alt: ev.imageAlt }] : [],
      where: { name: ev.venue, address: ev.address, mapUrl: query ? 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(query) : '' },
      buttons: buttons,
      description: ev.summary
    };
  }

  function setupCards(all, shown) {
    if (!window.PCEventModal) return;
    var byId = {};
    all.forEach(function (ev) { byId[ev.id] = ev; });
    var modal = window.PCEventModal.create({
      get: function (id) { return byId[id] ? cardItem(byId[id], new Date()) : null; },
      list: function () { return shown.map(function (ev) { return ev.id; }); },
      shareUrl: function (id) { return location.origin + '/events/e/' + encodeURIComponent(id) + '/'; }
    });
    // A click anywhere on a card opens it; its own links and buttons keep theirs.
    document.addEventListener('click', function (e) {
      var host = e.target.closest && e.target.closest('[data-ev-open]');
      if (!host || e.target.closest('a, button')) return;
      modal.open(host.getAttribute('data-ev-open'), true);
    });
    window.addEventListener('hashchange', modal.fromHash);
    window.addEventListener('popstate', modal.fromHash);
    modal.fromHash();
  }

  E.load(null, null, { includePast: true }).then(function (all) {
    var now = new Date();
    var events = all.filter(function (ev) { return ev.endAt >= now; });
    render(events);
    var featured = E.featuredOf(events);
    var shown = featured ? [featured].concat(events.filter(function (ev) { return ev !== featured; })) : events;
    setupCards(all, shown);
  });
})();
