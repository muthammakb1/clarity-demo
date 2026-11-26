/**
 * Calculators & Tools — "Traffic on mini forms" donut.
 */
(function ($) {
  'use strict';

  var MINI_FORM_TRAFFIC = [
    { name: 'PBC', pct: 63, color: '#818CF8' },
    { name: 'WBC', pct: 37, color: '#2DD4BF' }
  ];

  $(function () {
    SI.charts.donut('#mini-forms-donut', MINI_FORM_TRAFFIC,
      { size: 140, innerRadius: 40, outerRadius: 65, minLabel: 0 });
  });
})(jQuery);
