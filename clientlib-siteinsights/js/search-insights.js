/**
 * Search Insights — "Searches Over Time" area chart.
 */
(function ($) {
  'use strict';

  // Weekly data points across 3 months — 4 points per month
  var TREND_DATA = [
    { x: 0,  y: 45200 }, { x: 1,  y: 49800 }, { x: 2,  y: 47600 }, { x: 3,  y: 52400 },
    { x: 4,  y: 58100 }, { x: 5,  y: 63400 }, { x: 6,  y: 60200 }, { x: 7,  y: 67800 },
    { x: 8,  y: 71200 }, { x: 9,  y: 68400 }, { x: 10, y: 73900 }, { x: 11, y: 69500 }
  ];

  var MONTH_LABELS = { 0: 'Apr', 4: 'May', 8: 'Jun' };
  // Apr → rose-red, May → amber-gold, Jun → emerald-green
  var MONTH_COLORS = ['#F43F5E', '#F59E0B', '#10B981'];

  function formatK(v) {
    return v >= 1000 ? Math.round(v / 1000) + 'K' : String(v);
  }

  // Draw when the view is first shown (charts can't measure hidden containers)
  $(function () {
    SI.onView('search-insights', function () {
      SI.charts.area('#searches-chart', TREND_DATA, {
        xTicks: [0, 4, 8],
        xTickLabel: function (v) { return MONTH_LABELS[v] || ''; },
        yTickLabel: formatK,
        stroke: '#7C3AED',
        strokeWidth: 2.5,
        gradient: [['0%', '#A5B4FC', 0.5], ['60%', '#C4B5FD', 0.18], ['100%', '#E0E7FF', 0]],
        dot: function (i) {
          if (i % 4 === 0) {
            return { r: 5, halo: 10, fill: MONTH_COLORS[Math.floor(i / 4)], strokeWidth: 2 };
          }
          return { r: 3, fill: '#8B5CF6', strokeWidth: 1.5 };
        },
        activeDot: { r: 6, fill: '#FF5BA6' },
        tooltip: function (d) {
          var month = MONTH_LABELS[d.x];
          return '<div class="searches-trend__tooltip">' +
            (month ? '<p class="searches-trend__tooltip-month">' + month + '</p>' : '') +
            '<p class="searches-trend__tooltip-val">' + d.y.toLocaleString() + ' searches</p>' +
            '</div>';
        }
      });
    });
  });
})(jQuery);
