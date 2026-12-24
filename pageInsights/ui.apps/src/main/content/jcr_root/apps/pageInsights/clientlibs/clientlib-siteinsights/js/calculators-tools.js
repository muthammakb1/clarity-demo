/**
 * Forms & Calculators — loads /bin/analytics/calculators-tools for the selected
 * date range and fills Top Performing Forms, Top 10 Pages with Form Submission,
 * Tool Performance and the "Form submissions on mini form" donut, plus the
 * Executive Summary's "Top 10 Pages" card, which comes from the same response (topPages).
 * The "Device by form submits" donut is drawn by SI.renderDeviceFormSubmits, which
 * site-insights-api.js calls with the traffic-insights site metrics.
 * "Total conversions - Organic" (organicConversions) shows the month of the
 * calendar's "To" date and the two months before it, each a complete month.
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

  // Same device colours as "Traffic by Device" on Traffic Overview
  var DEVICE_COLORS = { mobile: '#6C63FF', desktop: '#1CB5B2' };

  /**
   * list: organicConversions of the API, newest month first ({ month: "Dec 2026", formSubmissions }).
   * The bars run oldest to newest (Oct, Nov, Dec), with the newest month darkest.
   * The bar chart waits for its container to have a size, so it can be drawn while the view is hidden.
   */
  function drawOrganicConversions(list) {
    var rows = $.grep($.isArray(list) ? list : [], function (r) {
      return typeof r.formSubmissions === 'number' && isFinite(r.formSubmissions);
    });
    var $chart = $('#organic-conversions-chart');
    if (!rows.length) {
      // No data (e.g. the API failed): clear the chart and stop it redrawing the old months
      var observer = $chart.data('siBarObserver');
      if (observer) observer.disconnect();
      $chart.empty();
      return;
    }
    SI.charts.bar($chart, $.map(rows, function (r, i) {
      return { name: r.month, value: r.formSubmissions, color: SI.charts.MONTH_COLORS[i] };
    }).reverse(), {
      yTickLabel: function (v) { return v >= 1000 ? v / 1000 + 'K' : String(v); },
      valueLabel: whole,
      unit: 'form submits'
    });
  }

  function whole(v) {
    return typeof v === 'number' && isFinite(v) ? Math.round(v).toLocaleString('en-US') : '';
  }

  /** hrefFn (optional): the page each name opens in a new tab */
  function renderTable(bodySel, list, labelFn, hrefFn) {
    var rows = $.isArray(list) ? list : [];
    var $body = $(bodySel).empty();
    $.each(rows, function (_, r) {
      var label = labelFn(r);
      var href = hrefFn ? hrefFn(r) : '';
      var $name = $('<td class="data-table__td"></td>');
      if (href) {
        $name.attr('title', label + ' (opens ' + href + ' in a new tab)').append(
          $('<a class="data-table__link" target="_blank" rel="noopener noreferrer"></a>').attr('href', href).text(label));
      } else {
        $name.attr('title', label).text(label);
      }
      $('<tr class="data-table__row"></tr>').append(
        $name,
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

  /**
   * Donut of each item's share of the total, drawn once the view is shown.
   * items: [{ name, value, color }]; an item with no value or 0 gets no slice (and no "0%" label).
   */
  function shareDonut(el, items) {
    var total = 0;
    $.each(items, function (_, it) { if (it.value > 0) total += it.value; });
    var slices = $.map(items, function (it) {
      return it.value > 0 ? { name: it.name, pct: it.value / total * 100, color: it.color } : null;
    });
    SI.onView('calculators-tools', function () {
      if (!slices.length) { $(el).empty(); return; }
      SI.charts.donut(el, slices, $.extend({}, DONUT_OPTIONS, { decimals: 0 }));
    });
  }

  function renderMiniForms(list) {
    var counts = {};
    $.each($.isArray(list) ? list : [], function (_, r) {
      if (typeof r.formSubmissions === 'number' && isFinite(r.formSubmissions)) counts[r.form] = r.formSubmissions;
    });
    $.each(MINI_FORMS, function (_, f) { $(f.stat).text(whole(counts[f.name])); });
    shareDonut('#mini-forms-donut', $.map(MINI_FORMS, function (f) {
      return { name: f.name, value: counts[f.name], color: f.color };
    }));
  }

  /** m: siteAnalyticsMetrics of the traffic-insights API ({} when it failed) */
  SI.renderDeviceFormSubmits = function (m) {
    var mobile = (m || {})['Mobile Form Submits'];
    var desktop = (m || {})['Non Mobile Form Submits'];
    $('#device-forms-mobile').text(whole(mobile));
    $('#device-forms-desktop').text(whole(desktop));
    shareDonut('#device-forms-donut', [
      { name: 'Mobile form submit', value: mobile, color: DEVICE_COLORS.mobile },
      { name: 'Desktop form submit', value: desktop, color: DEVICE_COLORS.desktop }
    ]);
  };

  function render(d) {
    renderTable('#top-forms-body', d.topPerformingForms, function (r) { return r.formName; });
    renderTable('#top-form-pages-body', d.topPagesWithFormSubmission,
      function (r) { return SI.pagePath(r.pageName); },
      function (r) { return SI.prodPageUrl(SI.pagePath(r.pageName)); });
    renderToolPerformance(d.toolPerformance);
    renderMiniForms(d.formSubmissionsOnMiniForm);
    drawOrganicConversions(d.organicConversions);
    SI.renderTopPages(d.topPages);
  }

  // The device card has its own shimmer: site-insights-api.js loads its data
  function setLoading(loading) {
    $('.si-view[data-view="calculators-tools"], .top-pages').find('.si-loading-skeleton')
      .not('.device-form-submits .si-loading-skeleton').prop('hidden', !loading);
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
    if (!$('#top-forms-body').length) return;
    SI.calculatorsTools.load();
    $(document).on('si:daterange', function () {
      setLoading(true);
      clearTimeout(timer);
      timer = setTimeout(SI.calculatorsTools.load, 300);
    });
  });
})(jQuery);
