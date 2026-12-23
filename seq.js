/*
 * Mind Your Light: scroll-driven frame sequence (the Kling product film, 200 WebP frames).
 * API mirrors the old canvas stage so the page code barely changes:
 *   MYLSeq.mount(el, { base, meta, lit, onColor }) -> { setProgress(p), ignite(), setPaused(b), isLit(), color() }
 * Unlit = frame 0 (lid on). ignite() plays the film up to the lit candle; scroll then drives the rest.
 */
(function () {
  'use strict';
  var LIT_T = 6.5;     // seconds: lit candle, evening — where the scroll story starts
  var BAND = 0.70;     // fraction of frame height that must stay visible (flowers on top, jar at the bottom)

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function ease(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }

  function mount(el, opts) {
    opts = opts || {};
    var meta = opts.meta, base = opts.base || 'seq/';
    var N = meta.n, fps = meta.fps, F0 = Math.round(LIT_T * fps);
    var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

    var canvas = document.createElement('canvas'), ctx = canvas.getContext('2d');
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
    el.appendChild(canvas);

    var cw = 0, ch = 0, dpr = 1, fw = 1080, fh = 1920;
    var imgs = new Array(577), loaded = new Array(577);
    var lit = opts.lit !== false, f = lit ? F0 : 0, ft = f, playing = null;
    var raf = 0, paused = false, last = 0, dirty = true, lastColor = '', lastWarm = -1;


    // Frame positions in the page remain at 10 fps. The lift and bloom have 30 fps samples.
    function patch(i) { return i > 420 && i < 483 && i !== 450; }
    function pickSet() {
      if (imgs[195]) return;
      var pending = [], active = 0;
      for (var k = 195; k <= 576; k++) {
        if (k % 3 === 0 || (k >= 402 && k < 483) || k >= 495) pending.push(k);
      }
      function priority(i) {
        if (i === 195 || i === 450 || i === 576) return i / 1000;
        var distance = Math.abs(i - ft * 3);
        if (distance < 9) return 1 + distance;
        return distance + (i % 24 === 0 ? 10 : i % 3 === 0 ? 410 : 810);
      }
      function pump() {
        while (active < 6 && pending.length) {
          var best = 0;
          for (var n = 1; n < pending.length; n++) {
            if (priority(pending[n]) < priority(pending[best])) best = n;
          }
          load(pending.splice(best, 1)[0]);
        }
      }
      function load(i) {
        active++;
        var im = imgs[i] = new Image();
        im.decoding = 'async';
        im.onload = function () {
          loaded[i] = true;
          if (i === 195 || i === 450 || Math.abs(i - f * 3) < 24) dirty = true;
          active--; pump();
        };
        im.onerror = function () {
          if (i === 195 && !im.dataset.retry) {
            im.dataset.retry = '1'; im.src = base + 'v1080/065.webp'; return;
          }
          active--; pump();
        };
        im.src = base + 'bloom/' + i + '.webp' + (i <= 294 ? '?v=focus1' : '');
      }
      pump();
    }
    // ask the browser to decode the frames just ahead of the playhead; it keeps and evicts them itself
    // (an ImageBitmap cache of 1080p frames ran a Retina Mac tab out of memory)
    var decoded = [], WIN = 6;
    function warm(c) {
      for (var d = -WIN; d <= WIN; d++) {
        var i = c + d;
        if (i < 0 || i > 576 || !loaded[i] || decoded[i] || !imgs[i].decode) continue;
        decoded[i] = true;
        imgs[i].decode().catch(function () {});
      }
    }
    function available(i) { return loaded[i] && (!patch(i) || loaded[450]); }
    function nearest(i) {
      if (i === 195 && !loaded[195]) return -1;
      if (available(i)) return i;
      for (var d = 1; d < 577; d++) {
        if (i - d >= 0 && available(i - d)) return i - d;
        if (i + d < 577 && available(i + d)) return i + d;
      }
      return -1;
    }

    function resize() {
      var r = el.getBoundingClientRect();
      dpr = Math.min(2, window.devicePixelRatio || 1);
      cw = Math.max(1, r.width); ch = Math.max(1, r.height);
      canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr);
      pickSet(); dirty = true; if (!raf) draw();
    }

    function color() { return meta.bg[clamp(Math.round(f), 0, N - 1)]; }

    function draw() {
      var i = nearest(clamp(Math.round(f*3),195,576));
      var bg = color();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = bg; ctx.fillRect(0, 0, canvas.width, canvas.height);
      if (i >= 0) {
        var W = canvas.width, H = canvas.height;
        var s = Math.min(Math.max(W / fw, H / fh), H / (BAND * fh));
        var pull=clamp((f-163)/21,0,1);
        pull=pull*pull*(3-2*pull);
        if(window.innerWidth>900)s+=(Math.min(s,H/(fh*.79),W/(fw*.97))-s)*pull;
        var dh = fh * s, dy = (H - dh) / 2;
        if(window.innerWidth>900){
          var offset=Math.max(0,dy+dh*.837-H*.91);
          dy-=Math.min(offset,(dh-H)/2)*(1-pull);
        }
        ctx.imageSmoothingQuality='high';
        // optional framing per frame (phones pull back as the bouquet grows, so it fits above the text)
        var z = opts.frame && opts.frame(f, W, H, fw, fh);
        if (z) { var s1 = z.h * H / (z.span * fh), dy1 = z.cy * H - z.mid * fh * s1; s = s + (s1 - s) * z.t; dh = fh * s; dy = dy + (dy1 - dy) * z.t; }
        var dw = fw * s, dx = (W - dw) / 2;
        if (patch(i)) {
          if(loaded[450])ctx.drawImage(imgs[450],dx,dy,dw,dh);
          ctx.drawImage(imgs[i],dx+dw*210/810,dy,dw*380/810,dh*870/1440);
        }else ctx.drawImage(imgs[i], dx, dy, dw, dh);
        // feather the photo into the fill colour where it doesn't reach the edges
        var fe = Math.min(70 * dpr, dw * 0.12);
        if (dx > 0.5) {
          var gl = ctx.createLinearGradient(dx, 0, dx + fe, 0); gl.addColorStop(0, bg); gl.addColorStop(1, hexA(bg, 0));
          ctx.fillStyle = gl; ctx.fillRect(dx - 1, 0, fe + 1, H);
          var gr = ctx.createLinearGradient(dx + dw, 0, dx + dw - fe, 0); gr.addColorStop(0, bg); gr.addColorStop(1, hexA(bg, 0));
          ctx.fillStyle = gr; ctx.fillRect(dx + dw - fe, 0, fe + 1, H);
        }
      }
      if (bg !== lastColor) { lastColor = bg; if (opts.onColor) opts.onColor(bg); }
      dirty = false;
      if (i >= 0 && i !== lastWarm) { lastWarm = i; warm(i); }
    }
    function hexA(hex, a) {
      var n = parseInt(hex.slice(1), 16);
      return 'rgba(' + (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + a + ')';
    }

    function frame(now) {
      raf = 0; if (paused) return;
      var dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60; last = now;
      if (playing) {
        if (playing.t0 == null) playing.t0 = now;
        var u = clamp((now - playing.t0) / playing.dur, 0, 1);
        f = ft = playing.from + (playing.to - playing.from) * ease(u); dirty = true;
        if (u >= 1) { var pr = playing; playing = null; lit = true; pr.resolve(); }
      } else if (Math.abs(ft - f) > 0.01) {
        f += (ft - f) * Math.min(1, dt * (f>=155 ? 7.5 : 10)); dirty = true;
      } else if (f !== ft) { f = ft; dirty = true; }
      if (dirty) draw();
      raf = requestAnimationFrame(frame);
    }
    function start() { if (!raf && !paused) { last = 0; raf = requestAnimationFrame(frame); } }

    var ro = window.ResizeObserver ? new ResizeObserver(resize) : null;
    if (ro) ro.observe(el); else window.addEventListener('resize', resize);
    resize(); start();

    return {
      setProgress: function (p) { if (!lit || playing) return; ft = F0 + clamp(+p || 0, 0, 1) * (N - 1 - F0); start(); },
      setFrame: function (fr) { if (!lit || playing) return; ft = clamp(+fr || 0, 0, N - 1);
      if(ft>=156&&ft<=192){
        var u=(ft-156)/36;
        ft=u<.17?156+9*u/.17:165+27*(1-Math.pow((1-u)/.83,1.27));
      } start(); },
      redraw: function () { dirty = true; start(); },
      ignite: function () {
        if (lit) return Promise.resolve();
        return new Promise(function (res) {
          playing = { from: f, to: F0, dur: reduce ? 500 : 3400, t0: null, resolve: res };
          start();
          setTimeout(function () { if (playing) { f = ft = F0; playing = null; lit = true; dirty = true; draw(); res(); } }, (reduce ? 500 : 3400) + 1200);
        });
      },
      setPaused: function (b) { paused = !!b; if (!paused) start(); },
      isLit: function () { return lit; },
      color: color
    };
  }

  window.MYLSeq = { mount: mount };
})();
