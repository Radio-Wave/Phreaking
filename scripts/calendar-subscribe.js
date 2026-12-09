/* ===========================================================================
 * "Subscribe to calendar" button, used on /calendar/ and /events/.
 *
 *   <div data-cal-subscribe></div>            a button that opens the choices
 *   <div data-cal-subscribe data-open></div>  the choices shown straight away
 *
 * The choices subscribe to the public Phreaking Google Calendar, so events
 * appear in the visitor's own calendar and stay up to date: Apple Calendar
 * (webcal), Google Calendar, Outlook, or copy the address for anything else.
 * ======================================================================== */
(function () {
  'use strict';

  var ICS = 'https://calendar.google.com/calendar/ical/3902ff71dc3fb1b056a764966090f6b1ac8e31893f53c7a6ee3064a9eddd189e%40group.calendar.google.com/public/basic.ics';
  var CHOICES = [
    { label: 'Apple Calendar', href: ICS.replace(/^https:/, 'webcal:') },
    { label: 'Google Calendar', href: 'https://calendar.google.com/calendar/u/0/r?cid=' + encodeURIComponent(ICS), ext: true },
    { label: 'Outlook', href: 'https://outlook.live.com/owa/?path=/calendar/action/compose&rru=addsubscription&url=' + encodeURIComponent(ICS), ext: true },
    { label: 'Other apps: copy link', copy: true }
  ];

  function choicesHTML() {
    return CHOICES.map(function (c, i) {
      return c.copy
        ? '<button type="button" class="cal-sub__choice" data-cal-copy>' + c.label + '</button>'
        : '<a class="cal-sub__choice" href="' + c.href + '"' + (c.ext ? ' target="_blank" rel="noopener"' : '') + '>' + c.label + (c.ext ? ' ↗' : '') + '</a>';
    }).join('');
  }

  function copy(btn) {
    var done = function () {
      btn.textContent = 'Link copied: paste it into your calendar app';
      setTimeout(function () { btn.textContent = CHOICES[3].label; }, 4000);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(ICS).then(done, function () { window.prompt('Copy this calendar link:', ICS); });
    } else {
      window.prompt('Copy this calendar link:', ICS);
    }
  }

  Array.prototype.forEach.call(document.querySelectorAll('[data-cal-subscribe]'), function (host, n) {
    var open = host.hasAttribute('data-open');
    var id = 'cal-sub-' + n;
    host.classList.add('cal-sub');
    host.innerHTML =
      (open ? '' : '<button type="button" class="ev-btn ev-btn--solid cal-sub__toggle" aria-expanded="false" aria-controls="' + id + '">+ Subscribe to calendar</button>') +
      '<div class="cal-sub__choices" id="' + id + '"' + (open ? '' : ' hidden') + '>' + choicesHTML() + '</div>';
    var toggle = host.querySelector('.cal-sub__toggle');
    var choices = host.querySelector('.cal-sub__choices');
    if (toggle) {
      toggle.addEventListener('click', function () {
        var show = choices.hidden;
        choices.hidden = !show;
        toggle.setAttribute('aria-expanded', String(show));
      });
    }
    host.querySelector('[data-cal-copy]').addEventListener('click', function (e) { copy(e.currentTarget); });
  });

  window.PCCalendarSubscribe = { ICS: ICS };
})();
