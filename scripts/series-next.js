/* ===========================================================================
 * "Next <series> event" block on /mixed-signals/ and /open-projector/.
 *
 * Fills the existing Date / Location / Map block from /json/upcoming-events.json
 * (via /scripts/events-data.js), so no date is ever typed into these pages
 * again. Markup:
 *
 *   <section class="meta" data-next-series="mixed-signals">
 *     <h4 data-next="heading">…</h4>          "Next Mixed Signals event: …"
 *     <time data-next="date">…</time>          "14th January 2027, 18:00 - 20:00"
 *     <p data-next="flag"></p>                 "Special edition" / "with KCL Createch"
 *     <p data-next="location">…</p>            venue + address
 *     <a data-next="rsvp">…</a>                ticket link (hidden when there is none)
 *     <p data-next="links"></p>                the event's extra links, if any
 *     <iframe data-next="map">                 Google Maps embed for the venue
 *     <div data-next="block">                  gets .is-special for a one-off date
 *
 * Whatever static text is in the page stays if the script cannot run. With no
 * upcoming date at all the block says "to be announced" rather than showing a
 * date that has passed.
 * ======================================================================== */
(function () {
  'use strict';
  var E = window.PCEvents;
  if (!E) return;

  var host = document.querySelector('[data-next-series]');
  if (!host) return;
  var series = host.getAttribute('data-next-series');
  var S = E.SERIES[series];
  if (!S) return;

  function q(name) { return document.querySelectorAll('[data-next="' + name + '"]'); }
  function each(name, fn) { Array.prototype.forEach.call(q(name), fn); }

  function setLocation(el, ev) {
    el.textContent = '';
    var lines = [ev.venue].concat(String(ev.address || '').split(/,\s*(?=[^,]*$)/));
    lines.filter(Boolean).forEach(function (line, i) {
      if (i) el.appendChild(document.createElement('br'));
      el.appendChild(document.createTextNode(line));
    });
  }

  E.load().then(function (events) {
    var live = events.filter(function (ev) { return ev.status !== 'cancelled'; });
    document.querySelectorAll('[data-ev-count]').forEach(function (el) {
      el.textContent = live.length ? String(live.length) : '';
    });

    var ev = E.nextOf(events, series);

    if (!ev) {
      each('heading', function (el) { el.textContent = 'Next ' + S.name + ' event: date to be announced'; });
      each('date', function (el) {
        el.textContent = 'To be announced';
        el.removeAttribute('datetime');
        el.classList.add('ev-tba');
      });
      each('flag', function (el) { el.textContent = ''; });
      each('location', function (el) { el.textContent = 'To be announced'; el.classList.add('ev-tba'); });
      each('rsvp', function (el) {
        el.href = E.INSTAGRAM;
        el.textContent = 'Follow @phreaking_collective for the next date ↗';
        el.target = '_blank';
        el.rel = 'noopener';
      });
      each('links', function (el) { el.textContent = ''; el.hidden = true; });
      each('map-block', function (el) { el.hidden = true; });
      return;
    }

    var d = E.dateParts(ev);
    each('heading', function (el) {
      el.textContent = 'Next ' + S.name + ' event: ' + d.long + (ev.flag ? ', ' + ev.flag : '');
    });
    each('date', function (el) {
      el.textContent = d.short + ', ' + d.startClock + ' - ' + d.endClock;
      el.setAttribute('datetime', ev.start);
    });
    // A hand-entered date for a series with a standing schedule is out of the
    // ordinary, so it is flagged even when no label was given.
    var flag = ev.flag || (!ev.generated && S.recurring ? 'Special edition' : '');
    each('flag', function (el) { el.textContent = flag; });
    if (!ev.generated) each('block', function (el) { el.classList.add('is-special'); });
    if (ev.online) {
      each('location', function (el) {
        el.textContent = '';
        var a = document.createElement('a');
        a.href = ev.onlineUrl;
        a.target = '_blank';
        a.rel = 'noopener';
        a.textContent = ev.venue + ' ↗';
        el.appendChild(a);
      });
    } else if (ev.venue || ev.address) each('location', function (el) { setLocation(el, ev); });
    each('rsvp', function (el) {
      if (ev.rsvpUrl) {
        el.href = ev.rsvpUrl;
        el.textContent = (ev.rsvpLabel || 'RSVP') + ' here';
        el.hidden = false;
      } else {
        el.hidden = true;
      }
    });
    each('links', function (el) {
      el.textContent = '';
      ev.links.forEach(function (l) {
        var a = document.createElement('a');
        a.className = 'ev-btn ev-btn--sm';
        a.href = l.url;
        a.textContent = l.label + ' ↗';
        if (!/^\//.test(l.url)) { a.target = '_blank'; a.rel = 'noopener'; }
        el.appendChild(a);
      });
      el.hidden = !ev.links.length;
    });
    var query = E.mapQuery(ev);
    each('map-block', function (el) { el.hidden = !query; });
    if (query) {
      each('map', function (el) {
        var src = 'https://www.google.com/maps?q=' + encodeURIComponent(query) + '&output=embed';
        if (el.getAttribute('src') !== src) el.setAttribute('src', src);
      });
    }

    // Structured data for the advertised session.
    var ld = document.createElement('script');
    ld.type = 'application/ld+json';
    ld.textContent = JSON.stringify(Object.assign({ '@context': 'https://schema.org' }, E.jsonLd(ev)));
    document.head.appendChild(ld);
  });
})();
