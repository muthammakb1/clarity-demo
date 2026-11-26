/**
 * Executive Summary — Login Data & App Downloads donuts.
 * (KPI tiles, the user-intent bars and all text are static in index.html.)
 */
(function ($) {
  'use strict';

  var LOGIN_DATA = [
    { name: 'Mobile Login',  pct: 63, color: '#5B6CFF' },
    { name: 'Desktop Login', pct: 37, color: '#1CB5B2' }
  ];

  var DOWNLOAD_DATA = [
    { name: 'Android', pct: 20, color: '#FF9F40' },
    { name: 'iOS',     pct: 80, color: '#8B5CF6' }
  ];

  // Draw when the view is first shown (charts can't measure hidden containers)
  $(function () {
    SI.onView('executive-summary', function () {
      var opts = { size: 116, innerRadius: 34, outerRadius: 56, minLabel: 12 };
      SI.charts.donut('#login-donut', LOGIN_DATA, opts);
      SI.charts.donut('#downloads-donut', DOWNLOAD_DATA, opts);
    });
  });
})(jQuery);
