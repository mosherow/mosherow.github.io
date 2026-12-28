/* ==========================================================
   Page behavior: starts the 3D animation, fades things in as
   you scroll, and highlights the current section in the menu.
   ========================================================== */

(function () {
  'use strict';

  var root = document.documentElement;
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function ready() { root.classList.add('is-ready'); }

  // show a plain photo instead of the 3D animation
  function usePhoto() {
    root.classList.add('no-webgl');
    var img = document.querySelector('.hero__fallback[data-src]');
    if (img) img.src = img.getAttribute('data-src');
  }

  // ---- tell the Contact section how tall the footer is
  var footer = document.querySelector('.site-footer');
  function measureFooter() { root.style.setProperty('--footer', footer.offsetHeight + 'px'); }
  if (footer) {
    measureFooter();
    window.addEventListener('resize', measureFooter);
    window.addEventListener('load', measureFooter);
  }

  // ---- 3D dot animation (falls back to a plain photo if it can't run)
  var canvas = document.getElementById('stage');
  if (window.Stage && canvas) {
    window.Stage.init(canvas, { reduced: reduced })
      .then(ready)
      .catch(function (err) {
        if (window.console) console.warn('3D animation is off:', err && err.message);
        usePhoto();
        ready();
      });
  } else {
    usePhoto();
    ready();
  }
  setTimeout(ready, 3500);

  // A photo that slides in should be fully downloaded and ready to draw
  // first; otherwise the slide plays over a half-loaded picture and
  // looks choppy. Waits at most a second and a half, then shows it anyway.
  function whenPhotoReady(el, show) {
    var img = el.querySelector('img');
    if (!img) return show();
    var done = false;
    function go() { if (!done) { done = true; show(); } }
    setTimeout(go, 1500);
    img.loading = 'eager';
    if (img.decode) img.decode().then(go, go);
    else if (img.complete) go();
    else { img.addEventListener('load', go); img.addEventListener('error', go); }
  }

  // ---- fade things in when they scroll into view
  var revealEls = Array.prototype.slice.call(document.querySelectorAll('[data-reveal]'));
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      var shown = 0;
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        var el = entry.target;
        el.style.setProperty('--d', (shown * 0.09) + 's');
        io.unobserve(el);
        shown++;
        if (el.getAttribute('data-reveal') === 'img') whenPhotoReady(el, function () { el.classList.add('is-in'); });
        else el.classList.add('is-in');
      });
    }, { rootMargin: '0px 0px -10% 0px', threshold: 0.06 });
    revealEls.forEach(function (el) { io.observe(el); });

    // Start downloading the page's photos about two screens before you
    // reach them, so they're ready by the time they slide in. This
    // watches each photo's frame, not the photo: the photo is masked off
    // until it slides in, and the browser counts a masked photo as out of
    // sight, so on its own it wouldn't start downloading until the slide
    // had already begun.
    var early = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        early.unobserve(entry.target);
        var img = entry.target.querySelector('img');
        img.loading = 'eager';
        if (img.decode) img.decode().catch(function () {});
      });
    }, { rootMargin: '0px 0px 200% 0px' });
    Array.prototype.forEach.call(document.querySelectorAll('img[loading="lazy"]'), function (img) { early.observe(img.parentNode); });

    // ---- highlight the current section in the menu
    var links = {};
    Array.prototype.forEach.call(document.querySelectorAll('.nav a'), function (a) {
      links[a.getAttribute('href').slice(1)] = a;
    });
    var spy = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        var link = links[entry.target.id];
        if (link) link.classList.toggle('is-active', entry.isIntersecting);
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    Object.keys(links).forEach(function (id) {
      var el = document.getElementById(id);
      if (el) spy.observe(el);
    });
  } else {
    revealEls.forEach(function (el) { el.classList.add('is-in'); });
  }

  // ---- the playable guitar. Its strings are drawn by the 3D animation
  // (particles.js) and its notes are made in sound.js. Run the cursor
  // across the strings, or tap one, to pluck it.
  var play = document.getElementById('play'), Guitar = window.Guitar;
  var strumBtn = document.querySelector('.strum'), soundBtn = document.querySelector('.sound');
  function guitarOn() {
    if (!play || !window.Stage || !window.Stage.api) return null;
    var r = play.getBoundingClientRect();
    return r.top < window.innerHeight && r.bottom > 0 ? window.Stage.api : null;
  }
  // i = which string (0 is low E), at = where along it, loud = 0 to 1,
  // x = where on the screen, so it's heard from that side
  function pluck(i, at, loud, x, wait) {
    var stage = window.Stage && window.Stage.api;
    if (stage) setTimeout(function () { stage.pluck(i, at, 0.03 + loud * 0.07); }, (wait || 0) * 1000);
    if (Guitar) Guitar.string(i, loud, (x / window.innerWidth * 2 - 1) * 0.8, wait);
  }
  // how far down the screen each string is at this x
  function stringLines(stage, x) {
    var h = canvas.clientHeight;
    return stage.stringsAt(x / canvas.clientWidth).map(function (hit) { return hit && { y: hit.y * h, at: hit.at, slope: hit.slope }; });
  }
  function overGuitar(y) { var r = play.getBoundingClientRect(); return y >= r.top && y <= r.bottom; }

  // Moving across a string, in any direction, plucks it. (On phones, a
  // sideways swipe strums; swiping up or down still scrolls the page.)
  var px = null, py = 0, pt = 0;
  window.addEventListener('pointermove', function (e) {
    var x = e.clientX, y = e.clientY, now = performance.now(), stage = guitarOn();
    if (stage && px !== null && (x !== px || y !== py) && overGuitar(y)) {
      var before = stringLines(stage, px), after = stringLines(stage, x);
      var speed = Math.sqrt((x - px) * (x - px) + (y - py) * (y - py)) / Math.max(8, now - pt), crossed = [];
      after.forEach(function (line, i) {
        if (!line || !before[i]) return;
        var was = py - before[i].y, is = y - line.y;
        if (was * is <= 0 && was !== 0) crossed.push({ i: i, at: line.at, when: Math.abs(was) / (Math.abs(was) + Math.abs(is) || 1) });
      });
      // one quick move can cross several strings: play them in order
      var took = Math.min(120, now - pt) / 1000, from = px;
      crossed.forEach(function (c) { pluck(c.i, c.at, Math.min(1, speed / 3.2), from + (x - from) * c.when, c.when * took); });
    }
    px = x; py = y; pt = now;
  }, { passive: true });
  function lift() { px = null; }
  document.documentElement.addEventListener('mouseleave', lift);
  window.addEventListener('pointerdown', function (e) { px = e.clientX; py = e.clientY; pt = performance.now(); }, { passive: true });
  window.addEventListener('pointerup', function (e) { if (e.pointerType !== 'mouse') lift(); }, { passive: true });
  window.addEventListener('pointercancel', lift, { passive: true });

  if (play) play.addEventListener('click', function (e) {
    var stage = guitarOn(), best = null, near = 30;
    if (!stage || e.target.closest('button')) return;
    stringLines(stage, e.clientX).forEach(function (line, i) {
      if (!line) return;
      var off = Math.abs(line.y - e.clientY) * Math.cos(line.slope);   // straight-line distance to the string
      if (off < near) { near = off; best = { i: i, at: line.at }; }
    });
    if (best) pluck(best.i, best.at, 0.6, e.clientX);
  });

  var down = true;
  function strum() {
    for (var n = 0; n < 6; n++) pluck(down ? n : 5 - n, 0.4 + Math.random() * 0.2, 0.55, window.innerWidth / 2, n * 0.038);
    down = !down;
  }
  function setSound(want) {
    var on = Guitar.turn(want);
    soundBtn.hidden = false;
    soundBtn.setAttribute('aria-pressed', String(on));
    soundBtn.textContent = on ? 'Sound on' : 'Sound off';
    strumBtn.textContent = on ? 'Strum' : 'Strum with sound';
  }
  if (strumBtn && soundBtn && Guitar && Guitar.supported) {
    strumBtn.hidden = false;
    strumBtn.addEventListener('click', function () { if (!Guitar.isOn()) setSound(true); strum(); });
    soundBtn.addEventListener('click', function () { setSound(!Guitar.isOn()); });
  }

  var year = document.getElementById('year');
  if (year) year.textContent = new Date().getFullYear();
})();
