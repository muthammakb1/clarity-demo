/**
 * Search Insights — loads /bin/analytics/search-insights for the selected
 * date range and fills the KPI tiles, the two search tables and the
 * "Searches Over Time" area chart.
 */
(function ($) {
  'use strict';

  var SI = (window.SI = window.SI || {});
  var API_PATH = '/bin/analytics/search-insights';
  var TREND_API_PATH = '/bin/analytics/searches-over-time';
  var VIEW = 'search-insights';
  var latestRequest = 0;

  var MONTH_PALETTE = ['#F43F5E', '#F59E0B', '#10B981', '#6C63FF', '#3B82F6', '#EC4899'];
  var MONTH_ABBR = {
    January: 'Jan', February: 'Feb', March: 'Mar', April: 'Apr', May: 'May', June: 'Jun',
    July: 'Jul', August: 'Aug', September: 'Sep', October: 'Oct', November: 'Nov', December: 'Dec'
  };

  function isNum(v) { return typeof v === 'number' && isFinite(v); }

  function whole(v) {
    return isNum(v) ? Math.round(v).toLocaleString('en-US') : '';
  }

  function percent(v) {
    return isNum(v) ? v.toFixed(2) + '%' : '';
  }

  function formatK(v) {
    return v >= 1000 ? Math.round(v / 1000) + 'K' : String(v);
  }

  // "June 2026" -> "Jun 2026"
  function abbreviateMonth(label) {
    var parts = String(label || '').split(' ');
    return (MONTH_ABBR[parts[0]] || parts[0]) + (parts[1] ? ' ' + parts[1] : '');
  }

  // "June 2026" -> sortable number (year * 12 + month index)
  function monthKey(label) {
    var parts = String(label || '').split(' ');
    var idx = Object.keys(MONTH_ABBR).indexOf(parts[0]);
    return (parseInt(parts[1], 10) || 0) * 12 + idx;
  }

  function setKpi(id, text) {
    $('.si-view[data-view="' + VIEW + '"] .kpi-card[data-id="' + id + '"] .kpi-card__value').text(text);
  }

  function renderKpis(m) {
    setKpi('total-searches', whole(m['Total Searches']));
    setKpi('search-start', whole(m['Search Start']));
    setKpi('search-conversion-rate', percent(m['Search Completion Rate']));
    setKpi('no-search-result', percent(m['No Search Result']));
    setKpi('search-users', whole(m['Search Users']));
  }

  function renderSearchKeywords(list) {
    var rows = $.isArray(list) ? list : [];
    var $body = $('#search-keywords-body').empty();
    $.each(rows, function (_, r) {
      $('<tr class="data-table__row"></tr>').append(
        $('<td class="data-table__td"></td>').text(r.searchTerm),
        $('<td class="data-table__td"></td>').text(whole(r.searchCount))
      ).appendTo($body);
    });
  }

  function renderTopClicks(list) {
    var rows = $.isArray(list) ? list : [];
    var $body = $('#top-clicks-body').empty();
    $.each(rows, function (_, r) {
      $('<tr class="data-table__row"></tr>').append(
        $('<td class="data-table__td"></td>').text(r.term),
        $('<td class="data-table__td"></td>').text(whole(r.clicks))
      ).appendTo($body);
    });
  }

  function renderSearchesOverTime(list) {
    var rows = $.isArray(list) ? list.slice() : [];
    // always chronological, regardless of server order
    rows.sort(function (a, b) { return monthKey(a.month) - monthKey(b.month); });

    var $legend = $('#searches-trend-legend').empty();
    $.each(rows, function (i, r) {
      var color = MONTH_PALETTE[i % MONTH_PALETTE.length];
      $('<span class="searches-trend__legend-item"></span>').append(
        $('<span class="searches-trend__legend-line"></span>').css('--dot-color', color),
        $('<span class="searches-trend__legend-label"></span>').text(abbreviateMonth(r.month))
      ).appendTo($legend);
    });

    SI.onView(VIEW, function () {
      var $wrap = $('#searches-chart');
      if (rows.length < 2) { $wrap.empty(); return; }

      var data = $.map(rows, function (r, i) { return { x: i, y: isNum(r.searchCount) ? r.searchCount : 0 }; });
      var xTicks = $.map(rows, function (_, i) { return i; });

      SI.charts.area('#searches-chart', data, {
        xTicks: xTicks,
        xTickLabel: function (i) { return abbreviateMonth(rows[i] && rows[i].month); },
        yTickLabel: formatK,
        stroke: '#7C3AED',
        strokeWidth: 2.5,
        gradient: [['0%', '#A5B4FC', 0.5], ['60%', '#C4B5FD', 0.18], ['100%', '#E0E7FF', 0]],
        dot: function (i) {
          return { r: 5, halo: 10, fill: MONTH_PALETTE[i % MONTH_PALETTE.length], strokeWidth: 2 };
        },
        activeDot: { r: 6, fill: '#FF5BA6' },
        tooltip: function (d, i) {
          var month = abbreviateMonth(rows[i] && rows[i].month);
          return '<div class="searches-trend__tooltip">' +
            (month ? '<p class="searches-trend__tooltip-month">' + month + '</p>' : '') +
            '<p class="searches-trend__tooltip-val">' + d.y.toLocaleString() + ' searches</p>' +
            '</div>';
        }
      });
    });
  }

  function render(m, topSearchKeywords, topClicks) {
    renderKpis(m);
    renderSearchKeywords(topSearchKeywords);
    renderTopClicks(topClicks);
  }

  function setSectionsLoading(loading) {
    $('#search-keywords-wrap, #top-clicks-wrap')
      .find('.si-loading-skeleton').prop('hidden', !loading);
  }

  function setChartLoading(loading) {
    $('#searches-chart-wrap').find('.si-loading-skeleton').prop('hidden', !loading);
  }

  var latestTrendRequest = 0;

  // main.js calls load() shortly after; replies still on their way are for the old dates
  $(document).on('si:daterange', function () {
    latestRequest++;
    latestTrendRequest++;
    setSectionsLoading(true);
    setChartLoading(true);
  });

  function loadSearchesOverTime() {
    var range = SI.dateRange.get();
    var request = ++latestTrendRequest;
    setChartLoading(true);

    return $.ajax({
      url: TREND_API_PATH,
      method: 'GET',
      dataType: 'json',
      data: { start: range.startDate }
    }).done(function (data) {
      if (request !== latestTrendRequest) return;
      var rows = ((data && data.searchesOverTimeInsights) || {}).searchesOverTime;
      renderSearchesOverTime(rows);
      setChartLoading(false);
    }).fail(function (xhr) {
      if (request !== latestTrendRequest) return;
      if (window.console) console.error('[Searches Over Time API]', xhr.status, xhr.statusText);
      renderSearchesOverTime([]);
      setChartLoading(false);
      if (SI.toast && SI.toast.error) SI.toast.error('Could not load searches over time data.');
    });
  }

  SI.searchInsights = {
    load: function () {
      var range = SI.dateRange.get();
      var request = ++latestRequest;

      setSectionsLoading(true);

      var trend = loadSearchesOverTime();

      var main = $.ajax({
        url: API_PATH,
        method: 'GET',
        dataType: 'json',
        data: { start: range.startDate, end: range.endDate }
      }).done(function (data) {
        if (request !== latestRequest) return; // a newer date range superseded this one
        var insights = (data && data.searchInsights) || {};
        render(insights.searchAnalyticsMetrics || {}, insights.topSearchKeywords, insights.topClicks);
        setSectionsLoading(false);
      }).fail(function (xhr) {
        if (request !== latestRequest) return;
        if (window.console) console.error('[Search Insights API]', xhr.status, xhr.statusText);
        render({}, [], []);
        setSectionsLoading(false);
        if (SI.toast && SI.toast.error) SI.toast.error('Could not load search insights data.');
      });

      // the KPI shimmer in main.js waits on this promise; the trend chart has its own loader
      return main;
    }
  };
})(jQuery);
