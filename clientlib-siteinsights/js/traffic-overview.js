/**
 * Traffic Overview — channel & device donuts and the "Top Cities by Users" map.
 */
(function ($) {
  'use strict';

  var CHANNEL_DATA = [
    { name: 'Organic Search', pct: 41, color: '#6C63FF' },
    { name: 'Direct',         pct: 26, color: '#FF5BA6' },
    { name: 'Paid Search',    pct: 17, color: '#FF9F40' },
    { name: 'Social',         pct: 9,  color: '#1CB5B2' },
    { name: 'Referral',       pct: 6,  color: '#34C759' }
  ];

  var DEVICE_DATA = [
    { name: 'Mobile',  pct: 69, color: '#6C63FF' },
    { name: 'Desktop', pct: 23, color: '#1CB5B2' },
    { name: 'Tablet',  pct: 8,  color: '#4B5563' }
  ];

  // Hardcoded city coordinates (the original looked these up online).
  var TOP_CITIES = [
    { name: 'Mumbai',    lat: 19.0760, lon: 72.8777, color: '#6C63FF' },
    { name: 'Bengaluru', lat: 12.9716, lon: 77.5946, color: '#FF5BA6' },
    { name: 'Delhi',     lat: 28.6517, lon: 77.2219, color: '#FF9F40' },
    { name: 'Pune',      lat: 18.5204, lon: 73.8567, color: '#1CB5B2' },
    { name: 'Hyderabad', lat: 17.3850, lon: 78.4867, color: '#34C759' },
    { name: 'Chennai',   lat: 13.0827, lon: 80.2707, color: '#8B5CF6' },
    { name: 'Kolkata',   lat: 22.5726, lon: 88.3639, color: '#3B82F6' },
    { name: 'Ahmedabad', lat: 23.0225, lon: 72.5714, color: '#F59E0B' },
    { name: 'Jaipur',    lat: 26.9124, lon: 75.7873, color: '#10B981' },
    { name: 'Surat',     lat: 21.1702, lon: 72.8311, color: '#EC4899' }
  ];

  // Calibrated equirectangular projection for the map's 612 × 696 viewBox.
  function project(lon, lat) {
    return { x: (lon - 66.8) * 19.94, y: (40.8 - lat) * 21.22 };
  }

  function renderMap() {
    var map = window.INDIA_MAP;
    if (!map) return;
    var svg = ['<svg viewBox="' + map.viewBox + '" aria-label="India map with city markers" class="top-cities-map__svg" xmlns="http://www.w3.org/2000/svg">'];
    $.each(map.locations, function (_, loc) {
      svg.push('<path d="' + loc.path + '" fill="#E8EEF8" stroke="#FFFFFF" stroke-width="1.5"><title>' + loc.name + '</title></path>');
    });
    $.each(TOP_CITIES, function (_, c) {
      var p = project(c.lon, c.lat);
      svg.push(
        '<g>' +
          '<circle cx="' + p.x + '" cy="' + p.y + '" r="10" fill="' + c.color + '" opacity="0.2"></circle>' +
          '<circle cx="' + p.x + '" cy="' + p.y + '" r="5" fill="' + c.color + '"></circle>' +
          '<text x="' + (p.x + 8) + '" y="' + (p.y + 4) + '" class="top-cities-map__label">' + c.name + '</text>' +
        '</g>');
    });
    svg.push('</svg>');
    $('#cities-map').html(svg.join(''));
  }

  // Draw when the view is first shown (charts can't measure hidden containers)
  $(function () {
    SI.onView('traffic-overview', function () {
      var opts = { size: 130, innerRadius: 38, outerRadius: 62, minLabel: 12 };
      SI.charts.donut('#channel-donut', CHANNEL_DATA, opts);
      SI.charts.donut('#device-donut', DEVICE_DATA, opts);
      renderMap();
    });
  });
})(jQuery);
