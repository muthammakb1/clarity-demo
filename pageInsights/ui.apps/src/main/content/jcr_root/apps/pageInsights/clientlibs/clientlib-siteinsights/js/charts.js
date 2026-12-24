/**
 * Site Insights — lightweight SVG charts (jQuery), drawn by hand to look and
 * animate like the Recharts charts on the original site:
 *
 *   SI.charts.donut(el, data, options)   — PieChart with an inner radius
 *   SI.charts.area(el, data, options)    — AreaChart with monotone curve,
 *                                          dashed grid, custom dots, tooltip
 *   SI.charts.bar(el, data, options)     — vertical bars with the value on top,
 *                                          same grid and axis style as the area chart
 */
(function ($) {
  'use strict';

  var SI = (window.SI = window.SI || {});
  var SVG_NS = 'http://www.w3.org/2000/svg';
  var RADIAN = Math.PI / 180;

  /* ─── helpers ──────────────────────────────────────────────────────────── */

  function svgEl(name, attrs) {
    var el = document.createElementNS(SVG_NS, name);
    $.each(attrs || {}, function (k, v) { el.setAttribute(k, v); });
    return el;
  }

  // Width of the widest label in px. Also measured in the fallback font, which the PDF export uses.
  var measurer = document.createElement('canvas').getContext('2d');
  function widestLabel(labels, fontSize) {
    var widest = 0;
    $.each(['Inter, sans-serif', 'sans-serif'], function (_, family) {
      measurer.font = fontSize + 'px ' + family;
      $.each(labels, function (_, text) { widest = Math.max(widest, measurer.measureText(text).width); });
    });
    return Math.ceil(widest);
  }

  // CSS "ease" = cubic-bezier(0.25, 0.1, 0.25, 1)
  function cubicBezier(p1x, p1y, p2x, p2y) {
    function a(a1, a2) { return 1 - 3 * a2 + 3 * a1; }
    function b(a1, a2) { return 3 * a2 - 6 * a1; }
    function c(a1) { return 3 * a1; }
    function calc(t, a1, a2) { return ((a(a1, a2) * t + b(a1, a2)) * t + c(a1)) * t; }
    function slope(t, a1, a2) { return 3 * a(a1, a2) * t * t + 2 * b(a1, a2) * t + c(a1); }
    return function (x) {
      if (x <= 0) return 0;
      if (x >= 1) return 1;
      var t = x;
      for (var i = 0; i < 8; i++) {
        var s = slope(t, p1x, p2x);
        if (s === 0) break;
        t -= (calc(t, p1x, p2x) - x) / s;
      }
      return calc(t, p1y, p2y);
    };
  }
  var ease = cubicBezier(0.25, 0.1, 0.25, 1);

  function animate(duration, delay, onFrame, onDone) {
    var start = null;
    function frame(now) {
      if (start === null) start = now;
      var t = Math.min(1, (now - start) / duration);
      onFrame(ease(t));
      if (t < 1) window.requestAnimationFrame(frame);
      else if (onDone) onDone();
    }
    setTimeout(function () { window.requestAnimationFrame(frame); }, delay || 0);
  }

  function polar(cx, cy, r, angle) {
    return { x: cx + r * Math.cos(-angle * RADIAN), y: cy + r * Math.sin(-angle * RADIAN) };
  }

  /** Annular sector path (angles in degrees, Recharts convention). */
  function sectorPath(cx, cy, inner, outer, startAngle, endAngle) {
    var delta = endAngle - startAngle;
    if (Math.abs(delta) < 0.0001) return '';
    var sweepFlag = delta < 0 ? 1 : 0;       // clockwise on screen when angle decreases
    var large = Math.abs(delta) > 180 ? 1 : 0;
    var os = polar(cx, cy, outer, startAngle), oe = polar(cx, cy, outer, endAngle);
    var is = polar(cx, cy, inner, endAngle),   ie = polar(cx, cy, inner, startAngle);
    return 'M' + os.x + ',' + os.y +
      'A' + outer + ',' + outer + ',0,' + large + ',' + sweepFlag + ',' + oe.x + ',' + oe.y +
      'L' + is.x + ',' + is.y +
      'A' + inner + ',' + inner + ',0,' + large + ',' + (1 - sweepFlag) + ',' + ie.x + ',' + ie.y + 'Z';
  }

  /* ─── Donut ────────────────────────────────────────────────────────────── */
  /**
   * @param {Element|string} el
   * @param {Array<{name, pct, color}>} data
   * @param {{size, innerRadius, outerRadius, minLabel}} opts
   *   minLabel: slices below this value get no % label (0 = label all)
   */
  function donut(el, data, opts) {
    var $el = $(el);
    if (!$el.length) return;
    var size = opts.size, cx = size / 2, cy = size / 2;
    var inner = opts.innerRadius, outer = opts.outerRadius;
    var minLabel = opts.minLabel == null ? 12 : opts.minLabel;
    var startAngle = 90, totalAngle = -360;       // startAngle 90 → endAngle -270
    var sum = 0;
    $.each(data, function (_, d) { sum += d.pct; });

    var svg = svgEl('svg', { 'class': 'si-chart si-chart--donut', width: size, height: size,
      viewBox: '0 0 ' + size + ' ' + size, role: 'img' });
    var gSectors = svgEl('g');
    var gLabels  = svgEl('g');
    svg.appendChild(gSectors);
    svg.appendChild(gLabels);

    var final = [];
    var acc = startAngle;
    $.each(data, function (i, d) {
      var ang = totalAngle * (d.pct / sum);
      final.push({ start: acc, end: acc + ang, ang: ang, d: d });
      acc += ang;
      var path = svgEl('path', { fill: d.color, stroke: '#fff', 'stroke-width': 2 });
      var title = svgEl('title');
      title.textContent = d.name + ': ' + (opts.decimals == null ? d.pct : d.pct.toFixed(opts.decimals)) + '%';
      path.appendChild(title);
      gSectors.appendChild(path);
    });
    $el.empty().append(svg);

    var paths = gSectors.childNodes;

    function draw(t) {
      var cur = startAngle;
      $.each(final, function (i, s) {
        var a = s.ang * t;
        paths[i].setAttribute('d', sectorPath(cx, cy, inner, outer, cur, cur + a));
        cur += a;
      });
    }

    function drawLabels() {
      $.each(final, function (i, s) {
        if (minLabel && s.d.pct < minLabel) return;
        var mid = (s.start + s.end) / 2;
        var p = polar(cx, cy, inner + (outer - inner) * 0.5, mid);
        var text = svgEl('text', { x: p.x, y: p.y, fill: '#fff', 'text-anchor': 'middle',
          'dominant-baseline': 'central', 'font-size': 9, 'font-weight': 700 });
        text.textContent = (opts.decimals == null ? s.d.pct : s.d.pct.toFixed(opts.decimals)) + '%';
        gLabels.appendChild(text);
      });
    }

    draw(0);
    // Recharts Pie: 400 ms delay, 1500 ms "ease"; labels appear once finished
    animate(1500, 400, draw, drawLabels);
  }

  /* ─── Monotone-X curve (same maths as d3.curveMonotoneX) ──────────────── */

  function monotonePath(pts) {
    var n = pts.length;
    if (n < 2) return '';
    var dx = [], m = [], t = [];
    var i;
    for (i = 0; i < n - 1; i++) {
      dx[i] = pts[i + 1].x - pts[i].x;
      m[i] = (pts[i + 1].y - pts[i].y) / dx[i];
    }
    // interior tangents (Steffen)
    for (i = 1; i < n - 1; i++) {
      var h0 = dx[i - 1], h1 = dx[i], s0 = m[i - 1], s1 = m[i];
      var p = (s0 * h1 + s1 * h0) / (h0 + h1);
      t[i] = (sign(s0) + sign(s1)) * Math.min(Math.abs(s0), Math.abs(s1), 0.5 * Math.abs(p)) || 0;
    }
    // end tangents
    t[0] = n > 2 ? endSlope(dx[0], m[0], t[1]) : m[0];
    t[n - 1] = n > 2 ? endSlope(dx[n - 2], m[n - 2], t[n - 2]) : m[0];

    var d = 'M' + pts[0].x + ',' + pts[0].y;
    for (i = 0; i < n - 1; i++) {
      var h = dx[i] / 3;
      d += 'C' + (pts[i].x + h) + ',' + (pts[i].y + h * t[i]) + ',' +
        (pts[i + 1].x - h) + ',' + (pts[i + 1].y - h * t[i + 1]) + ',' +
        pts[i + 1].x + ',' + pts[i + 1].y;
    }
    return d;

    function sign(x) { return x < 0 ? -1 : 1; }
    function endSlope(h, s, t1) { return h ? (3 * s - t1) / 2 : t1; }
  }

  /* ─── Nice ticks (Recharts getNiceTickValues for [0, max]) ────────────── */

  function niceTicks(max, count) {
    var rawStep = max / (count - 1);
    var mag = Math.pow(10, Math.floor(Math.log(rawStep) / Math.LN10));
    var norm = rawStep / mag;
    var step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag;
    var ticks = [];
    for (var i = 0; i < count; i++) ticks.push(step * i);
    return ticks;
  }

  /* ─── Area chart ───────────────────────────────────────────────────────── */
  /**
   * @param {Element|string} el  container (sized by CSS — width & height)
   * @param {Array<{x, y}>} data
   * @param {object} o
   *   o.xTicks, o.xTickLabel(x), o.yTickLabel(v)
   *   o.stroke, o.gradient [[offset,color,opacity]...]
   *   o.dot(index) → {r, fill, halo?} ; o.activeDot {r, fill}
   *   o.tooltip(point, index) → html
   */
  function area(el, data, o) {
    var $el = $(el);
    if (!$el.length) return;
    var margin = { top: 8, right: 8, left: 0, bottom: 0 };
    var yAxisWidth = 32, xAxisHeight = 30, axisFontSize = 9;
    var uid = 'si-area-' + Math.random().toString(36).slice(2, 8);
    var animated = false;

    var $tip = $('<div class="si-chart-tooltip"></div>');

    function render(animate_) {
      var W = $el.width(), H = $el.height();
      if (!W || !H) return;
      var xMin = data[0].x, xMax = data[data.length - 1].x;
      var yMax = 0;
      $.each(data, function (_, d) { yMax = Math.max(yMax, d.y); });
      var yTicks = niceTicks(yMax, 5);
      var yTop = yTicks[yTicks.length - 1];

      // Room for the value labels on the left and for half of the last label on the right
      var yLabels = $.map(yTicks, o.yTickLabel), xLabels = $.map(o.xTicks, o.xTickLabel);
      var xLabelWidth = widestLabel(xLabels, axisFontSize);
      var x0 = margin.left + Math.max(yAxisWidth, widestLabel(yLabels, axisFontSize) + 10);
      var x1 = W - Math.max(margin.right, Math.ceil(xLabelWidth / 2) + 2);
      var y0 = margin.top, y1 = H - margin.bottom - xAxisHeight;
      // Show every label if they fit, otherwise every 2nd, 3rd, … counted back from the last one
      var labelStep = Math.max(1, Math.ceil((xLabelWidth + 4) * (xLabels.length - 1) / (x1 - x0)));

      function sx(v) { return x0 + (v - xMin) / (xMax - xMin) * (x1 - x0); }
      function sy(v) { return y1 - v / yTop * (y1 - y0); }

      var pts = $.map(data, function (d) { return { x: sx(d.x), y: sy(d.y) }; });

      var svg = svgEl('svg', { 'class': 'si-chart si-chart--area', width: W, height: H,
        viewBox: '0 0 ' + W + ' ' + H });

      // defs: gradient + clip for the reveal animation
      var defs = svgEl('defs');
      var grad = svgEl('linearGradient', { id: uid + '-grad', x1: 0, y1: 0, x2: 0, y2: 1 });
      $.each(o.gradient, function (_, g) {
        grad.appendChild(svgEl('stop', { offset: g[0], 'stop-color': g[1], 'stop-opacity': g[2] }));
      });
      defs.appendChild(grad);
      var clip = svgEl('clipPath', { id: uid + '-clip' });
      var clipRect = svgEl('rect', { x: x0 - 2, y: 0, width: animate_ ? 0 : (x1 - x0 + 4), height: H });
      clip.appendChild(clipRect);
      defs.appendChild(clip);
      svg.appendChild(defs);

      // grid (horizontal, dashed)
      var grid = svgEl('g', { 'class': 'si-chart__grid' });
      $.each(yTicks, function (_, v) {
        grid.appendChild(svgEl('line', { x1: x0, x2: x1, y1: sy(v), y2: sy(v),
          stroke: '#DAE0E8', 'stroke-dasharray': '3 3' }));   // --si-line in main.css
      });
      svg.appendChild(grid);

      // axes labels
      var axisStyle = { 'font-size': axisFontSize, fill: '#7B8794' };
      $.each(o.xTicks, function (i, v) {
        if ((xLabels.length - 1 - i) % labelStep) return;
        var t = svgEl('text', $.extend({ x: sx(v), y: y1 + 8, dy: '0.71em', 'text-anchor': 'middle' }, axisStyle));
        t.textContent = xLabels[i];
        svg.appendChild(t);
      });
      $.each(yTicks, function (i, v) {
        var t = svgEl('text', $.extend({ x: x0 - 8, y: sy(v), dy: '0.355em', 'text-anchor': 'end' }, axisStyle));
        t.textContent = yLabels[i];
        svg.appendChild(t);
      });

      // cursor line (under the series)
      var cursor = svgEl('line', { y1: y0, y2: y1, stroke: '#CBD5E1', 'stroke-width': 1, visibility: 'hidden' });
      svg.appendChild(cursor);

      // series
      var line = monotonePath(pts);
      var series = svgEl('g', { 'clip-path': 'url(#' + uid + '-clip)' });
      series.appendChild(svgEl('path', { d: line + 'L' + pts[pts.length - 1].x + ',' + y1 + 'L' + pts[0].x + ',' + y1 + 'Z',
        fill: 'url(#' + uid + '-grad)', stroke: 'none' }));
      series.appendChild(svgEl('path', { d: line, fill: 'none', stroke: o.stroke, 'stroke-width': o.strokeWidth || 2 }));
      svg.appendChild(series);

      // dots (shown after the animation, as in Recharts)
      var dots = svgEl('g', { 'class': 'si-chart__dots' });
      $.each(pts, function (i, p) {
        var spec = o.dot(i);
        if (spec.halo) dots.appendChild(svgEl('circle', { cx: p.x, cy: p.y, r: spec.halo, fill: spec.fill, 'fill-opacity': 0.18 }));
        dots.appendChild(svgEl('circle', { cx: p.x, cy: p.y, r: spec.r, fill: spec.fill, stroke: '#fff', 'stroke-width': spec.strokeWidth || 1.5 }));
      });
      if (animate_) dots.setAttribute('visibility', 'hidden');
      svg.appendChild(dots);

      var active = svgEl('circle', { r: o.activeDot.r, fill: o.activeDot.fill, stroke: '#fff', 'stroke-width': 2, visibility: 'hidden' });
      svg.appendChild(active);

      $el.empty().append(svg).append($tip.removeClass('is-visible'));

      if (animate_) {
        animate(1500, 0, function (t) {
          clipRect.setAttribute('width', (x1 - x0 + 4) * t);
        }, function () { dots.removeAttribute('visibility'); });
      }

      // tooltip interaction
      $(svg).on('mousemove', function (e) {
        var off = $el.offset();
        var mx = e.pageX - off.left, my = e.pageY - off.top;
        if (mx < x0 - 1 || mx > x1 + 1 || my < y0 || my > y1) { hide(); return; }
        var best = 0, bestD = Infinity;
        $.each(pts, function (i, p) {
          var d = Math.abs(p.x - mx);
          if (d < bestD) { bestD = d; best = i; }
        });
        var p = pts[best];
        cursor.setAttribute('x1', p.x); cursor.setAttribute('x2', p.x);
        cursor.setAttribute('visibility', 'visible');
        active.setAttribute('cx', p.x); active.setAttribute('cy', p.y);
        active.setAttribute('visibility', 'visible');

        var first = !$tip.hasClass('is-visible');
        $tip.html(o.tooltip(data[best], best));
        var tw = $tip.outerWidth(), th = $tip.outerHeight();
        var tx = p.x + 10, ty = my + 10;
        if (tx + tw > W) tx = p.x - tw - 10;
        if (ty + th > H) ty = Math.max(0, my - th - 10);
        if (first) $tip.css('transition', 'none');
        $tip.css('transform', 'translate(' + tx + 'px,' + ty + 'px)').addClass('is-visible');
        if (first) { $tip[0].offsetWidth; $tip.css('transition', ''); }
      }).on('mouseleave', hide);

      function hide() {
        cursor.setAttribute('visibility', 'hidden');
        active.setAttribute('visibility', 'hidden');
        $tip.removeClass('is-visible');
      }
    }

    render(true);
    animated = true;

    var resizeTimer;
    $(window).on('resize', function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () { render(!animated); }, 60);
    });
  }

  /* ─── Bar chart ────────────────────────────────────────────────────────── */
  /**
   * Safe to call again with new data (it replaces the previous chart). It redraws
   * whenever its container changes size, including when a hidden view is shown.
   * @param {Element|string} el  container (sized by CSS — width & height)
   * @param {Array<{name, value, color, title}>} data
   *   title: hover text (default "name: value unit")
   * @param {object} o
   *   o.valueLabel(v), o.unit (used in the hover title)
   *   o.yTickLabel(v): leave out to draw no y axis, only a baseline
   *   o.barWidth (max bar width in px, default 40)
   */
  function bar(el, data, o) {
    var $el = $(el);
    if (!$el.length) return;
    var margin = { top: 18, right: 0, left: 0, bottom: 0 };
    var hasAxis = !!o.yTickLabel;
    var yAxisWidth = hasAxis ? 32 : 0, xAxisHeight = 24, radius = 4;
    var animated = false, lastW, lastH;

    function hoverText(d) { return d.title || d.name + ': ' + o.valueLabel(d.value) + ' ' + o.unit; }

    function barPath(x, w, y, bottom) {
      var r = Math.min(radius, w / 2, bottom - y);
      return 'M' + x + ',' + bottom + 'V' + (y + r) +
        'Q' + x + ',' + y + ',' + (x + r) + ',' + y + 'H' + (x + w - r) +
        'Q' + (x + w) + ',' + y + ',' + (x + w) + ',' + (y + r) + 'V' + bottom + 'Z';
    }

    function render() {
      var W = $el[0].clientWidth, H = $el[0].clientHeight;
      if (!W || !H || (W === lastW && H === lastH)) return;
      lastW = W;
      lastH = H;
      var x0 = margin.left + yAxisWidth, x1 = W - margin.right;
      var y0 = margin.top, y1 = H - margin.bottom - xAxisHeight;

      var yMax = 0;
      $.each(data, function (_, d) { yMax = Math.max(yMax, d.value); });
      var yTicks = hasAxis ? niceTicks(yMax || 1, 6) : [];
      // The axis ends at the first tick above the tallest bar (54,958 -> 60K, not 100K), so the bars fill the plot
      while (yTicks.length > 2 && yTicks[yTicks.length - 2] >= (yMax || 1)) yTicks.pop();
      var yTop = hasAxis ? yTicks[yTicks.length - 1] : yMax || 1;
      var band = (x1 - x0) / data.length;
      var width = Math.min(o.barWidth || 40, band * 0.6);

      function sy(v) { return y1 - v / yTop * (y1 - y0); }

      var svg = svgEl('svg', { 'class': 'si-chart si-chart--bar', width: W, height: H,
        viewBox: '0 0 ' + W + ' ' + H, role: 'img',
        'aria-label': $.map(data, hoverText).join(', ') });

      $.each(yTicks, function (_, v) {
        svg.appendChild(svgEl('line', { x1: x0, x2: x1, y1: sy(v), y2: sy(v),
          stroke: '#DAE0E8', 'stroke-dasharray': '3 3' }));   // --si-line in main.css
        var t = svgEl('text', { x: x0 - 8, y: sy(v), dy: '0.355em', 'text-anchor': 'end', 'font-size': 9, fill: '#7B8794' });
        t.textContent = o.yTickLabel(v);
        svg.appendChild(t);
      });
      if (!hasAxis) svg.appendChild(svgEl('line', { x1: x0, x2: x1, y1: y1, y2: y1, stroke: '#CBD5E1' }));

      var gLabels = svgEl('g');
      var bars = $.map(data, function (d, i) {
        var cx = x0 + band * (i + 0.5);
        var g = svgEl('g');
        var title = svgEl('title');
        title.textContent = hoverText(d);
        g.appendChild(title);
        // transparent full-height hit area, so short bars are easy to hover
        g.appendChild(svgEl('rect', { x: cx - band / 2, y: y0, width: band, height: y1 - y0, fill: 'transparent' }));
        var path = svgEl('path', { fill: d.color });
        g.appendChild(path);
        svg.appendChild(g);

        var name = svgEl('text', { x: cx, y: y1 + 8, dy: '0.71em', 'text-anchor': 'middle',
          'font-size': 11, 'font-weight': 500, fill: '#5B6677' });
        name.textContent = d.name;
        svg.appendChild(name);

        var value = svgEl('text', { x: cx, y: sy(d.value) - 6, 'text-anchor': 'middle',
          'font-size': band < 44 ? 10 : 11, 'font-weight': 700, fill: '#111827' });
        value.textContent = o.valueLabel(d.value);
        gLabels.appendChild(value);
        return { path: path, x: cx - width / 2, value: d.value };
      });
      svg.appendChild(gLabels);

      function draw(t) {
        $.each(bars, function (_, b) {
          b.path.setAttribute('d', b.value > 0 ? barPath(b.x, width, sy(b.value * t), y1) : '');
        });
      }

      $el.empty().append(svg);
      // A value label wider than its bar's slot would run into the next one's: shrink it to fit
      $.each(gLabels.childNodes, function (_, text) {
        var room = band - 4, w = text.getComputedTextLength();
        if (w > room) text.setAttribute('font-size', (parseFloat(text.getAttribute('font-size')) * room / w).toFixed(1));
      });
      if (animated) { draw(1); return; }
      animated = true;
      draw(0);
      gLabels.setAttribute('visibility', 'hidden');
      animate(800, 0, draw, function () { gLabels.removeAttribute('visibility'); });
    }

    render();

    var previous = $el.data('siBarObserver');
    if (previous) previous.disconnect();
    var resizeTimer;
    var observer = new window.ResizeObserver(function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(render, 60);
    });
    observer.observe($el[0]);
    $el.data('siBarObserver', observer);
  }

  // Month comparisons use one hue: newest month darkest
  var MONTH_COLORS = ['#3524C7', '#6C63FF', '#A5A0FF'];

  SI.charts = { donut: donut, area: area, bar: bar, MONTH_COLORS: MONTH_COLORS };
})(jQuery);
