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

  var year = document.getElementById('year');
  if (year) year.textContent = new Date().getFullYear();
})();
