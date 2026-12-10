/* ===========================================================================
 * Event card pop-up, shared by /events/ and /past-events/.
 *
 * The Can We Start Again? event modal (scripts/cwsa-events.js) as a reusable
 * piece: header with type badge, title and date; poster with a thumbnail
 * strip; buttons; description; ← → / swipe to browse; esc to close.
 *
 * Each event has a link of its own: opening one puts its slug in the address
 * bar (/events/#mixed-signals-2027-01-14, /past-events/#event-glitch-night),
 * and opening that address opens the same card. "Copy link" copies it.
 *
 *   var modal = PCEventModal.create({
 *     get:  function (slug) { return item or null },  // any event, by slug
 *     list: function () { return [slug, …] },          // what ← → step through
 *     onClose: function () {}                          // optional
 *   });
 *   modal.open(slug, true)    // true: add the slug to the address bar
 *   modal.close(true)
 *   modal.fromHash()          // open/close to match location.hash; returns
 *                             // whether the hash named an event
 *
 * An item: { slug, title, type (colours the card: Talk, Workshop,
 *   Performance, Screening, Event), labels: [..], day,
 *   time, images: [{ src, thumb, alt }], notice (HTML), where: { name,
 *   address, mapUrl }, buttons: [{ label, url, primary } | { label, onClick }],
 *   description (text; blank lines split paragraphs), counterNoun }
 * ======================================================================== */
(function (root) {
  'use strict';

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function safeUrl(u) {
    u = String(u || '').trim();
    return /^(https?:\/\/|\/|#)/i.test(u) ? u : '';
  }

  function create(opts) {
    var modal = el('div', 'evm');
    modal.setAttribute('aria-hidden', 'true');
    modal.innerHTML =
      '<div class="evm__backdrop" data-close></div>' +
      '<button type="button" class="evm__arrow evm__arrow--prev" aria-label="Previous event">&#8592;</button>' +
      '<button type="button" class="evm__arrow evm__arrow--next" aria-label="Next event">&#8594;</button>' +
      '<article class="evm__card" role="dialog" aria-modal="true" aria-labelledby="evm-title">' +
        '<header class="evm__head">' +
          '<div class="evm__headline">' +
            '<div class="evm__tags"></div>' +
            '<h3 class="evm__title" id="evm-title"></h3>' +
          '</div>' +
          '<div class="evm__when"><span class="evm__day"></span><span class="evm__time"></span></div>' +
          '<button type="button" class="evm__close" aria-label="Close event details">[x]</button>' +
        '</header>' +
        '<div class="evm__scroll">' +
          '<p class="evm__notice"></p>' +
          '<figure class="evm__poster"></figure>' +
          '<p class="evm__where"></p>' +
          '<div class="evm__ticket"></div>' +
          '<div class="evm__desc"></div>' +
        '</div>' +
        '<footer class="evm__foot">' +
          '<span class="evm__counter" aria-live="polite"></span>' +
          '<span class="evm__foot-right">' +
            '<span class="evm__hint" aria-hidden="true">&#8592; &#8594; / swipe to browse &middot; esc to close</span>' +
            '<button type="button" class="evm__share">[ copy link ]</button>' +
          '</span>' +
        '</footer>' +
      '</article>';
    document.body.appendChild(modal);

    var q = function (s) { return modal.querySelector(s); };
    var card = q('.evm__card'), tags = q('.evm__tags'), title = q('.evm__title');
    var day = q('.evm__day'), time = q('.evm__time'), notice = q('.evm__notice');
    var poster = q('.evm__poster'), where = q('.evm__where'), ticket = q('.evm__ticket');
    var desc = q('.evm__desc'), counter = q('.evm__counter'), scroll = q('.evm__scroll');
    var closeBtn = q('.evm__close'), share = q('.evm__share');

    var current = null;
    var lastFocus = null;
    var mainImg = null;

    function isOpen() { return modal.getAttribute('aria-hidden') === 'false'; }

    /* opts.shareUrl(slug) gives the event's share page (its own preview
     * image in iMessage etc., see dev-tools/build-share-pages.js). */
    function linkFor(slug) {
      if (typeof opts.shareUrl === 'function') {
        var u = opts.shareUrl(slug);
        if (u) return u;
      }
      return location.origin + location.pathname + location.search + '#' + slug;
    }

    function setImage(images, i) {
      if (!mainImg || !images[i]) return;
      mainImg.src = images[i].src;
      mainImg.alt = images[i].alt || '';
      poster.querySelectorAll('.evm__thumb').forEach(function (t, ti) { t.classList.toggle('active', ti === i); });
    }

    function render(item) {
      var labels = (item.labels || []).filter(Boolean);
      card.dataset.label = item.type || labels[0] || '';
      tags.textContent = '';
      labels.forEach(function (l) { tags.appendChild(el('span', 'evm__label', l)); });
      title.textContent = item.title || '';
      day.textContent = item.day || '';
      time.textContent = item.time || '';
      notice.innerHTML = item.notice || '';

      poster.textContent = '';
      poster.hidden = false;
      mainImg = null;
      var images = (item.images || []).filter(function (im) { return im && safeUrl(im.src); });
      if (images.length) {
        mainImg = el('img');
        mainImg.src = images[0].src;
        mainImg.alt = images[0].alt || '';
        poster.appendChild(mainImg);
        if (images.length > 1) {
          var strip = el('div', 'evm__thumbs');
          images.forEach(function (im, i) {
            var b = el('button', 'evm__thumb' + (i === 0 ? ' active' : ''));
            b.type = 'button';
            b.setAttribute('aria-label', 'Show photo ' + (i + 1) + ' of ' + images.length);
            var t = el('img');
            t.src = im.thumb || im.src; t.alt = ''; t.loading = 'lazy';
            b.appendChild(t);
            b.addEventListener('click', function () { setImage(images, i); });
            strip.appendChild(b);
          });
          poster.appendChild(strip);
        }
      } else {
        poster.hidden = true;
      }

      where.textContent = '';
      var w = item.where || {};
      if (w.name || w.address) {
        where.appendChild(document.createTextNode(w.name || w.address));
        if (w.name && w.address) where.appendChild(el('small', '', w.address));
        if (safeUrl(w.mapUrl)) {
          var m = el('a', '', 'Map ↗');
          m.href = w.mapUrl; m.target = '_blank'; m.rel = 'noopener';
          var line = el('small');
          line.appendChild(m);
          where.appendChild(line);
        }
      }

      ticket.textContent = '';
      (item.buttons || []).forEach(function (b) {
        var n;
        if (b.onClick) {
          n = el('button', b.primary ? 'is-primary' : '', b.label);
          n.type = 'button';
          n.addEventListener('click', b.onClick);
        } else {
          var href = safeUrl(b.url);
          if (!href) return;
          n = el('a', b.primary ? 'is-primary' : '', b.label);
          n.href = href;
          if (/^https?:/i.test(href)) { n.target = '_blank'; n.rel = 'noopener'; }
        }
        ticket.appendChild(n);
      });

      desc.textContent = '';
      String(item.description || '').split(/\n\s*\n/).forEach(function (para) {
        if (para.trim()) desc.appendChild(el('p', '', para.trim()));
      });

      var slugs = opts.list ? opts.list() : [];
      var pos = slugs.indexOf(item.slug);
      if (pos >= 0 && slugs.length > 1) {
        counter.textContent = (item.counterNoun || 'evt') + ' ' + pad(pos + 1) + ' / ' + pad(slugs.length);
        modal.removeAttribute('data-single');
      } else {
        counter.textContent = '';
        modal.setAttribute('data-single', '');
      }
      share.textContent = '[ copy link ]';
    }

    function open(slug, writeUrl, replace) {
      var item = opts.get(slug);
      if (!item) return false;
      if (!isOpen()) lastFocus = document.activeElement;
      current = slug;
      render(item);
      modal.setAttribute('aria-hidden', 'false');
      document.body.classList.add('evm-open');
      scroll.scrollTop = 0;
      closeBtn.focus();
      if (writeUrl && location.hash !== '#' + slug) {
        history[replace ? 'replaceState' : 'pushState'](null, '', '#' + slug);
      }
      return true;
    }

    function close(writeUrl) {
      if (!isOpen()) return;
      modal.setAttribute('aria-hidden', 'true');
      document.body.classList.remove('evm-open');
      current = null;
      if (writeUrl && location.hash) history.pushState(null, '', location.pathname + location.search);
      if (lastFocus && lastFocus.focus) lastFocus.focus();
      lastFocus = null;
      if (opts.onClose) opts.onClose();
    }

    function step(dir) {
      var slugs = opts.list ? opts.list() : [];
      if (slugs.length < 2) return;
      var pos = slugs.indexOf(current);
      var next = slugs[((pos < 0 ? 0 : pos) + dir + slugs.length) % slugs.length];
      // Browsing replaces the address rather than stacking history, so Back
      // still closes the card.
      open(next, true, true);
    }

    function fromHash() {
      var raw = '';
      try { raw = decodeURIComponent(location.hash.replace(/^#/, '')); } catch (e) { raw = ''; }
      if (raw && opts.get(raw)) {
        if (current !== raw) open(raw, false);
        return true;
      }
      close(false);
      return false;
    }

    closeBtn.addEventListener('click', function () { close(true); });
    q('.evm__arrow--prev').addEventListener('click', function () { step(-1); });
    q('.evm__arrow--next').addEventListener('click', function () { step(1); });
    modal.addEventListener('click', function (e) {
      if (e.target.hasAttribute('data-close')) close(true);
    });
    share.addEventListener('click', function () {
      if (!current) return;
      var url = linkFor(current);
      var done = function () { share.textContent = '[ link copied ]'; };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(done, function () { window.prompt('Copy this link:', url); });
      } else {
        window.prompt('Copy this link:', url);
      }
    });

    document.addEventListener('keydown', function (e) {
      if (!isOpen()) return;
      if (e.key === 'Escape') close(true);
      else if (e.key === 'ArrowLeft') step(-1);
      else if (e.key === 'ArrowRight') step(1);
      else if (e.key === 'Tab') {
        var f = Array.prototype.filter.call(modal.querySelectorAll('button, a[href]'), function (n) { return n.offsetParent !== null; });
        if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
      }
    });

    var touchX = 0;
    scroll.addEventListener('touchstart', function (e) { touchX = e.touches[0].clientX; }, { passive: true });
    scroll.addEventListener('touchend', function (e) {
      var dx = e.changedTouches[0].clientX - touchX;
      if (Math.abs(dx) > 48) step(dx < 0 ? 1 : -1);
    }, { passive: true });

    return { open: open, close: close, fromHash: fromHash, isOpen: isOpen, current: function () { return current; }, el: modal };
  }

  root.PCEventModal = { create: create };
})(typeof window !== 'undefined' ? window : this);
