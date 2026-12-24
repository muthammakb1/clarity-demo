/**
 * Site Insights — loads /bin/analytics/traffic-insights for the selected date
 * range and fills the Executive Summary and Traffic Overview tiles, plus the
 * "Device by form submits" card on Forms & Calculators.
 * The API is called on the current origin, so the domain is never hardcoded.
 */
(function ($) {
  'use strict';

  var SI = (window.SI = window.SI || {});
  var API_PATH = '/bin/analytics/traffic-insights';
  var latestRequest = 0;
  var lastMetrics = null;
  var SVG_NS = 'http://www.w3.org/2000/svg';

  function svgEl(name, attrs) {
    var el = document.createElementNS(SVG_NS, name);
    $.each(attrs || {}, function (k, v) { el.setAttribute(k, v); });
    return el;
  }

  function isNum(v) { return typeof v === 'number' && isFinite(v); }

  function whole(v) {
    return isNum(v) ? Math.round(v).toLocaleString('en-US') : '';
  }

  function decimal(v) {
    return isNum(v) ? v.toFixed(2) : '';
  }

  function percent(v) {
    return isNum(v) ? v.toFixed(2) + '%' : '';
  }

  function duration(seconds) {
    if (!isNum(seconds)) return '';
    var total = Math.round(seconds);
    var m = Math.floor(total / 60), s = total % 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }

  function share(part, total) {
    return isNum(part) && isNum(total) && total > 0 ? part / total * 100 : null;
  }

  function compact(v) {
    if (!isNum(v)) return '';
    var abs = Math.abs(v);
    if (abs >= 1e6) return (v / 1e6).toFixed(1).replace(/\.0$/, '') + 'M';
    if (abs >= 1e3) return (v / 1e3).toFixed(1).replace(/\.0$/, '') + 'K';
    return whole(v);
  }

  var CHANNEL_COLORS = {
    'Organic Search': '#6C63FF',
    'Direct':         '#FF5BA6',
    'Paid Search':    '#FF9F40',
    'Social':         '#1CB5B2',
    'Referral':       '#34C759'
  };
  var CHANNEL_FALLBACK_COLORS = ['#8B5CF6', '#3B82F6', '#F59E0B', '#10B981', '#EC4899'];

  function channelColor(name, i) {
    return CHANNEL_COLORS[name] || CHANNEL_FALLBACK_COLORS[i % CHANNEL_FALLBACK_COLORS.length];
  }

  var CITY_PALETTE = ['#6C63FF', '#FF5BA6', '#FF9F40', '#1CB5B2', '#34C759', '#8B5CF6', '#3B82F6', '#F59E0B', '#10B981', '#EC4899'];

  // Lat/lon lookup for plotting markers on the India map (the API only
  // returns city name + visits, not coordinates).
  var CITY_COORDS = {
    'Mumbai':        { lat: 19.0760, lon: 72.8777 },
    'Bengaluru':     { lat: 12.9716, lon: 77.5946 },
    'Delhi':         { lat: 28.6517, lon: 77.2219 },
    'Pune':          { lat: 18.5204, lon: 73.8567 },
    'Hyderabad':     { lat: 17.3850, lon: 78.4867 },
    'Chennai':       { lat: 13.0827, lon: 80.2707 },
    'Kolkata':       { lat: 22.5726, lon: 88.3639 },
    'Ahmedabad':     { lat: 23.0225, lon: 72.5714 },
    'Jaipur':        { lat: 26.9124, lon: 75.7873 },
    'Surat':         { lat: 21.1702, lon: 72.8311 },
    'Lucknow':       { lat: 26.8467, lon: 80.9462 },
    'Nagpur':        { lat: 21.1458, lon: 79.0882 },
    'Bhopal':        { lat: 23.2599, lon: 77.4126 },
    'Indore':        { lat: 22.7196, lon: 75.8577 },
    'Chandigarh':    { lat: 30.7333, lon: 76.7794 },
    'Kochi':         { lat: 9.9312,  lon: 76.2673 },
    'Coimbatore':    { lat: 11.0168, lon: 76.9558 },
    'Visakhapatnam': { lat: 17.6868, lon: 83.2185 },
    'Patna':         { lat: 25.5941, lon: 85.1376 },
    'Noida':         { lat: 28.5355, lon: 77.3910 },
    'Gurgaon':       { lat: 28.4595, lon: 77.0266 },
    'Gurugram':      { lat: 28.4595, lon: 77.0266 },
    'New Delhi':     { lat: 28.6139, lon: 77.2090 },
    'Bangalore':     { lat: 12.9716, lon: 77.5946 },
    'Thane':         { lat: 19.2183, lon: 72.9781 },
    'Navi Mumbai':   { lat: 19.0330, lon: 73.0297 },
    'Nashik':        { lat: 19.9975, lon: 73.7898 },
    'Vadodara':      { lat: 22.3072, lon: 73.1812 },
    'Rajkot':        { lat: 22.3039, lon: 70.8022 },
    'Kanpur':        { lat: 26.4499, lon: 80.3319 },
    'Varanasi':      { lat: 25.3176, lon: 82.9739 },
    'Agra':          { lat: 27.1767, lon: 78.0081 },
    'Ghaziabad':     { lat: 28.6692, lon: 77.4538 },
    'Faridabad':     { lat: 28.4089, lon: 77.3178 },
    'Ludhiana':      { lat: 30.9010, lon: 75.8573 },
    'Dehradun':      { lat: 30.3165, lon: 78.0322 },
    'Guwahati':      { lat: 26.1445, lon: 91.7362 },
    'Bhubaneswar':   { lat: 20.2961, lon: 85.8245 },
    'Ranchi':        { lat: 23.3441, lon: 85.3096 },
    'Raipur':        { lat: 21.2514, lon: 81.6296 },
    'Vijayawada':    { lat: 16.5062, lon: 80.6480 },
    'Madurai':       { lat: 9.9252,  lon: 78.1198 },
    'Thiruvananthapuram': { lat: 8.5241, lon: 76.9366 }
  };

  // Calibrated equirectangular projection for the map's 612 × 696 viewBox.
  function projectCity(lon, lat) {
    return { x: (lon - 66.8) * 19.94, y: (40.8 - lat) * 21.22 };
  }

  function setKpi(view, id, text) {
    $('.si-view[data-view="' + view + '"] .kpi-card[data-id="' + id + '"] .kpi-card__value').text(text);
  }

  function renderLogins(m) {
    var total = m['Total Login'];
    var mobile = share(m['Mobile Logins'], total);
    var desktop = share(m['Non Mobile Logins'], total);

    $('#login-total').text(whole(total));
    $('#login-mobile-pct').text(percent(mobile));
    $('#login-desktop-pct').text(percent(desktop));

    SI.onView('executive-summary', function () {
      var $wrap = $('#login-donut');
      if (mobile === null || desktop === null) { $wrap.empty(); return; }
      SI.charts.donut('#login-donut', [
        { name: 'Mobile Login',  pct: mobile,  color: '#5B6CFF' },
        { name: 'Desktop Login', pct: desktop, color: '#1CB5B2' }
      ], { size: 116, innerRadius: 34, outerRadius: 56, minLabel: 12, decimals: 0 });
    });
  }

  function renderDownloads(m) {
    var android = m['Android App Downloads'];
    var ios = m['IOS App Downloads'];
    var hasData = isNum(android) || isNum(ios);
    var a = isNum(android) ? android : 0;
    var i = isNum(ios) ? ios : 0;
    var total = a + i;
    var androidPct = hasData ? share(a, total) : null;
    var iosPct = hasData ? share(i, total) : null;

    $('#downloads-total').text(hasData ? whole(total) : '');
    $('#downloads-android-pct').text(percent(androidPct));
    $('#downloads-ios-pct').text(percent(iosPct));

    SI.onView('executive-summary', function () {
      if (androidPct === null || iosPct === null) { $('#downloads-donut').empty(); return; }
      SI.charts.donut('#downloads-donut', [
        { name: 'Android', pct: androidPct, color: '#FF9F40' },
        { name: 'iOS',     pct: iosPct,     color: '#8B5CF6' }
      ], { size: 116, innerRadius: 34, outerRadius: 56, minLabel: 12, decimals: 0 });
    });
  }

  function renderChannels(channels) {
    var list = $.isArray(channels) ? channels : [];
    var total = 0;
    $.each(list, function (_, c) { if (isNum(c.visits)) total += c.visits; });

    var $legend = $('#channel-legend').empty();
    var chartData = [];
    $.each(list, function (i, c) {
      var pct = share(c.visits, total);
      if (pct === null) return;
      pct = Math.round(pct);
      var color = channelColor(c.channel, i);
      chartData.push({ name: c.channel, pct: pct, color: color });

      $('<li class="donut-chart-card__legend-item"></li>').append(
        $('<span class="donut-chart-card__legend-dot"></span>').css('background-color', color),
        $('<span class="donut-chart-card__legend-name"></span>').text(c.channel),
        $('<span class="donut-chart-card__legend-stat"></span>').text(pct + '% ').append(
          $('<span class="donut-chart-card__legend-visits"></span>').text('(' + compact(c.visits) + ')')
        )
      ).appendTo($legend);
    });

    SI.onView('traffic-overview', function () {
      var $wrap = $('#channel-donut');
      if (!chartData.length) { $wrap.empty(); return; }
      SI.charts.donut('#channel-donut', chartData, { size: 130, innerRadius: 38, outerRadius: 62, minLabel: 12 });
    });
  }

  function renderDevices(m) {
    var mobile = m['Mobile Visits'];
    var desktop = m['Non Mobile Visits'];
    var hasData = isNum(mobile) || isNum(desktop);
    var mob = isNum(mobile) ? mobile : 0;
    var desk = isNum(desktop) ? desktop : 0;
    var total = mob + desk;
    var mobilePct = hasData ? share(mob, total) : null;
    var desktopPct = hasData ? share(desk, total) : null;

    var $legend = $('#device-legend').empty();
    if (hasData) {
      $('<li class="donut-chart-card__legend-item"></li>').append(
        $('<span class="donut-chart-card__legend-dot" style="background-color: #6C63FF;"></span>'),
        $('<span class="donut-chart-card__legend-name"></span>').text('Mobile'),
        $('<span class="donut-chart-card__legend-stat"></span>').text(Math.round(mobilePct) + '% ').append(
          $('<span class="donut-chart-card__legend-visits"></span>').text('(' + compact(mob) + ')')
        )
      ).appendTo($legend);
      $('<li class="donut-chart-card__legend-item"></li>').append(
        $('<span class="donut-chart-card__legend-dot" style="background-color: #1CB5B2;"></span>'),
        $('<span class="donut-chart-card__legend-name"></span>').text('Desktop'),
        $('<span class="donut-chart-card__legend-stat"></span>').text(Math.round(desktopPct) + '% ').append(
          $('<span class="donut-chart-card__legend-visits"></span>').text('(' + compact(desk) + ')')
        )
      ).appendTo($legend);
    }

    SI.onView('traffic-overview', function () {
      var $wrap = $('#device-donut');
      if (!hasData) { $wrap.empty(); return; }
      SI.charts.donut('#device-donut', [
        { name: 'Mobile',  pct: mobilePct,  color: '#6C63FF' },
        { name: 'Desktop', pct: desktopPct, color: '#1CB5B2' }
      ], { size: 130, innerRadius: 38, outerRadius: 62, minLabel: 12, decimals: 0 });
    });
  }

  // API page values look like "in::campaign:bhps-national-nazar-painting";
  // the "in::" prefix is dropped and only the page name after it is shown.
  function formatLandingPage(page) {
    if (typeof page !== 'string') return '';
    return page.replace(/^in::/, '');
  }

  function renderLandingPages(pages) {
    var list = $.isArray(pages) ? pages : [];
    var $body = $('#landing-pages-body').empty();

    $.each(list, function (_, p) {
      $('<tr class="data-table__row"></tr>').append(
        $('<td class="data-table__td"></td>').text(formatLandingPage(p.page)),
        $('<td class="data-table__td"></td>').text(compact(p.visits)),
        $('<td class="data-table__td"></td>').text(percent(p.percentOfTotal)),
        $('<td class="data-table__td"></td>').text(percent(p.bounceRate))
      ).appendTo($body);
    });
  }

  function renderTopCities(cities) {
    var list = $.isArray(cities) ? cities : [];

    var $legend = $('#top-cities-list').empty();
    $.each(list, function (i, c) {
      $('<li class="top-cities-map__item"></li>').append(
        $('<span class="top-cities-map__color-dot"></span>').css('background-color', CITY_PALETTE[i % CITY_PALETTE.length]),
        $('<span class="top-cities-map__name"></span>').text(c.city),
        $('<span class="top-cities-map__pct"></span>').text(percent(c.percentOfTotal))
      ).appendTo($legend);
    });

    SI.onView('traffic-overview', function () {
      var map = window.INDIA_MAP;
      var $wrap = $('#cities-map');
      if (!map || !list.length) { $wrap.empty(); return; }

      var svg = svgEl('svg', { viewBox: map.viewBox, 'aria-label': 'India map with city markers',
        'class': 'top-cities-map__svg' });
      $.each(map.locations, function (_, loc) {
        // Fill dark enough to survive TVs/projectors that clip near-white to white (see --si-line in main.css)
        var path = svgEl('path', { d: loc.path, fill: '#C9D4E7', stroke: '#FFFFFF', 'stroke-width': 1.5 });
        var title = svgEl('title');
        title.textContent = loc.name;
        path.appendChild(title);
        svg.appendChild(path);
      });
      $.each(list, function (i, c) {
        var coords = CITY_COORDS[c.city];
        if (!coords) return;
        var color = CITY_PALETTE[i % CITY_PALETTE.length];
        var p = projectCity(coords.lon, coords.lat);
        var g = svgEl('g');
        g.appendChild(svgEl('circle', { cx: p.x, cy: p.y, r: 10, fill: color, opacity: 0.35 }));
        g.appendChild(svgEl('circle', { cx: p.x, cy: p.y, r: 5, fill: color }));
        var text = svgEl('text', { x: p.x + 8, y: p.y + 4, 'class': 'top-cities-map__label' });
        text.textContent = c.city;
        g.appendChild(text);
        svg.appendChild(g);
      });
      $wrap.empty().append(svg);
    });
  }

  function render(m, trafficByChannel, topLandingPages, topCitiesByUsers) {
    var ex = 'executive-summary', tr = 'traffic-overview';

    setKpi(ex, 'visits', whole(m['Visits']));
    setKpi(ex, 'unique-visitors', whole(m['Unique Visitors']));
    setKpi(ex, 'leads', whole(m['Total Form Fills']));
    setKpi(ex, 'conversion-rate', percent(m['Conversion Rate']));
    setKpi(ex, 'bounce-rate', percent(m['Bounce Rate']));
    setKpi(ex, 'avg-engagement', duration(m['Avg. Engagement Time']));
    renderLogins(m);

    renderDownloads(m);

    setKpi(tr, 'visits', whole(m['Visits']));
    setKpi(tr, 'unique-visitors', whole(m['Unique Visitors']));
    setKpi(tr, 'new-visitors', whole(m['New Visitors']));
    setKpi(tr, 'returning-visitors', whole(m['Repeat Visitors']));
    setKpi(tr, 'pages-per-session', decimal(m['Pages Per Session']));
    setKpi(tr, 'bounce-rate', percent(m['Bounce Rate']));
    renderChannels(trafficByChannel);
    renderDevices(m);
    renderLandingPages(topLandingPages);
    renderTopCities(topCitiesByUsers);

    // "Device by form submits" on Forms & Calculators (drawn by calculators-tools.js)
    if (SI.renderDeviceFormSubmits) SI.renderDeviceFormSubmits(m);
  }

  // Cards on both tabs and the device card are covered by a shimmer from the date change until new data arrives.
  // The channel conversions, Top 10 Pages, YTD Performance and Monthly Performance cards have their own:
  // channel-campaign-geo.js, calculators-tools.js and executive-summary.js load their data.
  function setLoading(loading) {
    $('.si-view[data-view="executive-summary"], .si-view[data-view="traffic-overview"], .device-form-submits')
      .find('.si-loading-skeleton')
      .not('.channel-conversions .si-loading-skeleton, .top-pages .si-loading-skeleton, ' +
        '.ytd-performance .si-loading-skeleton, .monthly-performance .si-loading-skeleton')
      .prop('hidden', !loading);
  }

  // main.js calls load() shortly after; replies still on their way are for the old dates
  $(document).on('si:daterange', function () {
    latestRequest++;
    setLoading(true);
  });

  SI.siteInsights = {
    load: function () {
      var range = SI.dateRange.get();
      var request = ++latestRequest;

      setLoading(true);

      return $.ajax({
        url: API_PATH,
        method: 'GET',
        dataType: 'json',
        data: { start: range.startDate, end: range.endDate }
      }).done(function (data) {
        if (request !== latestRequest) return; // a newer date range superseded this one
        var insights = (data && data.trafficInsights) || {};
        lastMetrics = insights.siteAnalyticsMetrics || {};
        render(lastMetrics, insights.trafficByChannel, insights.topLandingPages, insights.topCitiesByUsers);
        setLoading(false);
      }).fail(function (xhr) {
        if (request !== latestRequest) return;
        if (window.console) console.error('[Site Insights API]', xhr.status, xhr.statusText);
        render({}, [], [], []);
        setLoading(false);
        if (SI.toast && SI.toast.error) SI.toast.error('Could not load site insights data.');
      });
    }
  };
})(jQuery);
