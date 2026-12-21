/**
 * Forms & Calculators — loads /bin/analytics/calculators-tools for the selected
 * date range and fills Top Performing Forms, Top 10 Pages with Form Submission,
 * Tool Performance and the "Form submissions on mini form" donut, plus the
 * Executive Summary's "Top 10 Pages" card, which comes from the same response (topPages).
 * The "Device by form submits" donut still uses static data until its API is
 * defined. "Total conversions - Organic" follows the date picker, but its monthly
 * values are also dummy data for now.
 */
(function ($) {
  'use strict';

  var SI = (window.SI = window.SI || {});
  var API_PATH = '/bin/analytics/calculators-tools';
  var latestRequest = 0;

  var DONUT_OPTIONS = { size: 140, innerRadius: 40, outerRadius: 65, minLabel: 0 };

  // Mini form labels as the API returns them in "form", with the colours of the legend
  var MINI_FORMS = [
    { name: 'PQC', color: '#818CF8', stat: '#mini-form-pqc' },
    { name: 'WBC', color: '#2DD4BF', stat: '#mini-form-wbc' }
  ];

  // Dummy data; same device colours as "Traffic by Device" on Traffic Overview
  var DEVICE_FORM_SUBMITS = [
    { name: 'Mobile form submit', pct: 68, color: '#6C63FF' },
    { name: 'Desktop form submit', pct: 32, color: '#1CB5B2' }
  ];

  // Dummy data: organic form submits per calendar month, Jan to Dec
  var ORGANIC_FORM_SUBMITS = [28640, 26915, 30280, 33750, 35120, 29860, 31402, 41209, 43195, 45870, 38540, 34310];

  /** The "From" month picked in the calendar and the two months before it, newest first. */
  function organicConversions() {
    return $.map(SI.recentMonths(3), function (month, i) {
      return {
        name: month.toLocaleDateString('en-US', { month: 'short', year: 'numeric' }),
        value: ORGANIC_FORM_SUBMITS[month.getMonth()],
        color: SI.charts.MONTH_COLORS[i]
      };
    });
  }

  function drawOrganicConversions() {
    SI.charts.bar('#organic-conversions-chart', organicConversions(), {
      yTickLabel: function (v) { return v >= 1000 ? v / 1000 + 'K' : String(v); },
      valueLabel: whole,
      unit: 'form submits'
    });
  }

  function whole(v) {
    return typeof v === 'number' && isFinite(v) ? Math.round(v).toLocaleString('en-US') : '';
  }

  function renderTable(bodySel, list, labelFn) {
    var rows = $.isArray(list) ? list : [];
    var $body = $(bodySel).empty();
    $.each(rows, function (_, r) {
      var label = labelFn(r);
      $('<tr class="data-table__row"></tr>').append(
        $('<td class="data-table__td"></td>').attr('title', label).text(label),
        $('<td class="data-table__td"></td>').text(whole(r.formSubmissions))
      ).appendTo($body);
    });
  }

  // "in::resources:tools:paint-quotation-tool" -> "Paint Quotation Tool"
  function toolName(raw) {
    return String(raw || '').split(':').pop().replace(/-/g, ' ')
      .replace(/\b[a-z]/g, function (c) { return c.toUpperCase(); });
  }

  function renderToolPerformance(list) {
    var rows = $.isArray(list) ? list : [];
    var $body = $('#tool-performance-body').empty();
    $.each(rows, function (_, r) {
      var $row = $('<tr class="data-table__row"></tr>').append(
        $('<td class="data-table__td"></td>').attr('title', SI.pagePath(r.toolPage)).text(toolName(r.toolPage)));
      var rate = typeof r.conversionRate === 'number' ? r.conversionRate.toFixed(2) + '%' : '';
      $.each([whole(r.totalVisits), whole(r.toolStarts), whole(r.toolSubmits), whole(r.formSubmits), rate], function (_, text) {
        $('<td class="data-table__td"></td>').text(text || '\u2013').appendTo($row);
      });
      $row.appendTo($body);
    });
  }

  function renderMiniForms(list) {
    var counts = {}, total = 0;
    $.each($.isArray(list) ? list : [], function (_, r) {
      if (typeof r.formSubmissions === 'number' && isFinite(r.formSubmissions)) counts[r.form] = r.formSubmissions;
    });
    $.each(MINI_FORMS, function (_, f) {
      $(f.stat).text(whole(counts[f.name]));
      if (counts[f.name] > 0) total += counts[f.name];
    });

    // A form with no submissions gets no slice (and no "0%" label)
    var slices = $.map(MINI_FORMS, function (f) {
      return counts[f.name] > 0 ? { name: f.name, pct: counts[f.name] / total * 100, color: f.color } : null;
    });
    SI.onView('calculators-tools', function () {
      if (!slices.length) { $('#mini-forms-donut').empty(); return; }
      SI.charts.donut('#mini-forms-donut', slices, $.extend({}, DONUT_OPTIONS, { decimals: 0 }));
    });
  }

  function render(d) {
    renderTable('#top-forms-body', d.topPerformingForms, function (r) { return r.formName; });
    renderTable('#top-form-pages-body', d.topPagesWithFormSubmission, function (r) { return SI.pagePath(r.pageName); });
    renderToolPerformance(d.toolPerformance);
    renderMiniForms(d.formSubmissionsOnMiniForm);
    SI.renderTopPages(d.topPages);
  }

  function setLoading(loading) {
    $('.si-view[data-view="calculators-tools"], .top-pages').find('.si-loading-skeleton').prop('hidden', !loading);
  }

  SI.calculatorsTools = {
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
        if (request !== latestRequest) return;
        render((data && data.calculatorsTools) || {});
        setLoading(false);
      }).fail(function (xhr) {
        if (request !== latestRequest) return;
        if (window.console) console.error('[Forms & Calculators API]', xhr.status, xhr.statusText);
        render({});
        setLoading(false);
        if (SI.toast && SI.toast.error) SI.toast.error('Could not load forms & calculators data.');
      });
    }
  };

  var timer = null;
  $(function () {
    // Draw when the view is first shown (charts can't measure hidden containers)
    SI.onView('calculators-tools', function () {
      SI.charts.donut('#device-forms-donut', DEVICE_FORM_SUBMITS, DONUT_OPTIONS);
      drawOrganicConversions();
    });
    $(document).on('si:daterange', drawOrganicConversions);

    if (!$('#top-forms-body').length) return;
    SI.calculatorsTools.load();
    $(document).on('si:daterange', function () {
      setLoading(true);
      clearTimeout(timer);
      timer = setTimeout(SI.calculatorsTools.load, 300);
    });
  });
})(jQuery);
