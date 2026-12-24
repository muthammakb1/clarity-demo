/**
 * Executive Summary — Monthly Performance, YTD Performance, Top 10 Pages and
 * Conversions by marketing channel. Monthly Performance uses dummy data until its
 * API is defined, but already follows the date picker.
 * YTD Performance loads /bin/analytics/ytd-performance for the calendar's "to" date:
 * 1 January to the end of the month before that month, against the same period last year.
 * Top 10 Pages shows the topPages data that calculators-tools.js loads.
 * Conversions by marketing channel shows the Channel Performance data that
 * channel-campaign-geo.js loads.
 * (The KPI tiles and the login and app-downloads donuts are filled by
 * site-insights-api.js from the API response.)
 */
(function ($) {
  'use strict';

  var SI = (window.SI = window.SI || {});

  /* ─── Dummy data ───────────────────────────────────────────────────────── */

  // One value per calendar month, Jan to Dec
  var MONTHLY = [
    { el: '#monthly-visits-chart', unit: 'visits',
      values: [1012480, 968350, 1045210, 1098640, 1123905, 1076330, 1131480, 1208915, 1340022, 1887570, 1264772, 1187640] },
    { el: '#monthly-visitors-chart', unit: 'unique visitors',
      values: [702310, 671880, 724560, 760425, 781230, 748915, 786340, 838720, 924446, 1288440, 894669, 823115] },
    { el: '#monthly-forms-chart', unit: 'form submits',
      values: [29850, 27410, 31260, 34120, 35980, 31745, 33690, 42870, 43065, 54952, 32335, 35210] }
  ];

  /* ─── YTD Performance API ──────────────────────────────────────────────── */

  var YTD_API_PATH = '/bin/analytics/ytd-performance';
  var latestYtdRequest = 0;
  var ytdTimer = null;

  // Rows of the card, in order; key: field of currentYear, lastYear and change in the API
  var YTD_ROWS = [
    { name: 'Visits',          key: 'visits' },
    { name: 'Monthly Unique Visitors', key: 'monthlyUniqueVisitors' },   // each month's unique visitors, added up
    { name: 'Form Submits',    key: 'formSubmits' },
    { name: 'Conversion Rate', key: 'conversionRate', isRate: true }
  ];

  /* ─── Formatting ───────────────────────────────────────────────────────── */

  function isNum(v) { return typeof v === 'number' && isFinite(v); }
  function whole(v) { return Math.round(v).toLocaleString('en-US'); }
  function percent(v) { return v.toFixed(2) + '%'; }

  // Two decimals for millions, so 1.26M and 1.34M stay distinguishable
  function compact(v) {
    if (v >= 1e6) return (v / 1e6).toFixed(2) + 'M';
    if (v >= 1e3) return (v / 1e3).toFixed(v >= 1e5 ? 0 : 1) + 'K';
    return whole(v);
  }

  function monthName(date, withYear) {
    return date.toLocaleDateString('en-US', withYear ? { month: 'short', year: 'numeric' } : { month: 'short' });
  }

  /* ─── Monthly Performance ──────────────────────────────────────────────── */

  function drawMonthly() {
    var months = SI.recentMonths(3);   // newest first
    var oldest = months[months.length - 1];
    var sameYear = oldest.getFullYear() === months[0].getFullYear();
    $('#monthly-range').text(monthName(oldest, !sameYear) + ' \u2013 ' + monthName(months[0], true));

    $.each(MONTHLY, function (_, metric) {
      SI.charts.bar(metric.el, $.map(months, function (month, i) {
        var value = metric.values[month.getMonth()];
        return {
          name: monthName(month),
          value: value,
          color: SI.charts.MONTH_COLORS[i],
          title: monthName(month, true) + ': ' + whole(value) + ' ' + metric.unit
        };
      }), { valueLabel: compact, barWidth: 36 });
    });
  }

  /* ─── YTD Performance ──────────────────────────────────────────────────── */

  function ytdBar(value, max, fill, label) {
    return $('<div class="user-intent-card__bar-row"></div>').append(
      $('<div class="user-intent-card__bar-track"></div>').append(
        $('<div class="user-intent-card__bar"></div>').addClass(fill)
          .css('width', (isNum(value) && max > 0 ? value / max * 100 : 0) + '%')
      ),
      $('<span class="user-intent-card__value"></span>').text(label)
    );
  }

  // "2026-11-30" -> local date (new Date("2026-11-30") would be UTC and can show the day before)
  function parseDay(s) {
    var p = String(s || '').split('-');
    return p.length === 3 ? new Date(+p[0], p[1] - 1, +p[2]) : null;
  }

  // { startDate: "2026-01-01", endDate: "2026-11-30" } -> "Jan – Nov 2026" ("Jan 2026" for one month)
  function periodText(period) {
    var start = parseDay(period && period.startDate), end = parseDay(period && period.endDate);
    if (!start || !end) return '';
    return start.getMonth() === end.getMonth() ? monthName(end, true)
      : monthName(start) + ' \u2013 ' + monthName(end, true);
  }

  var ytdTooltip = null;   // the card's own text, used while the periods are not known

  /** d: ytdPerformance of the API ({} before it loads or when it failed) */
  function renderYtd(d) {
    var current = d.currentYear || {}, last = d.lastYear || {}, change = d.change || {};
    var $info = $('.ytd-performance .login-data-card__info-wrap');
    if (ytdTooltip === null) ytdTooltip = $info.attr('data-tooltip') || '';
    var now = periodText(current), before = periodText(last);
    $info.attr('data-tooltip', now && before
      ? now + ' compared with ' + before + '. Each metric has its own scale.' : ytdTooltip);

    var $list = $('#ytd-list').empty();
    $.each(YTD_ROWS, function (_, row) {
      var cur = current[row.key], prev = last[row.key], diff = change[row.key];
      var max = Math.max(isNum(cur) ? cur : 0, isNum(prev) ? prev : 0);
      var format = function (v) { return isNum(v) ? (row.isRate ? percent(v) : whole(v)) : '\u2013'; };
      var $delta = $('<span class="ytd-performance__delta"></span>');
      if (isNum(diff)) {
        var text = Math.abs(diff).toFixed(1) + '%';   // change in percent, for the conversion rate too
        $delta.toggleClass('ytd-performance__delta--down', diff < 0)
          .attr('aria-label', (diff < 0 ? 'Down ' : 'Up ') + text + ' on last year')
          .text((diff < 0 ? '\u25BC ' : '\u25B2 ') + text);
      } else {
        $delta.prop('hidden', true);   // no change without both years
      }
      $('<li class="user-intent-card__row"></li>').append(
        $('<span class="user-intent-card__name"></span>').text(row.name),
        $('<div class="user-intent-card__bars"></div>').append(
          ytdBar(cur, max, 'ytd-performance__fill--current', format(cur)),
          ytdBar(prev, max, 'ytd-performance__fill--last', format(prev))
        ),
        $delta
      ).appendTo($list);
    });
  }

  function setYtdLoading(loading) {
    $('.ytd-performance .si-loading-skeleton').prop('hidden', !loading);
  }

  SI.ytdPerformance = {
    load: function () {
      var request = ++latestYtdRequest;
      setYtdLoading(true);

      return $.ajax({
        url: YTD_API_PATH,
        method: 'GET',
        dataType: 'json',
        data: { end: SI.dateRange.get().endDate }
      }).done(function (data) {
        if (request !== latestYtdRequest) return; // a newer date range superseded this one
        renderYtd((data && data.ytdPerformance) || {});
        setYtdLoading(false);
      }).fail(function (xhr) {
        if (request !== latestYtdRequest) return;
        if (window.console) console.error('[YTD Performance API]', xhr.status, xhr.statusText);
        renderYtd({});
        setYtdLoading(false);
        if (SI.toast && SI.toast.error) SI.toast.error('Could not load YTD performance data.');
      });
    }
  };

  /* ─── Ranked bars (Top 10 Pages, channel conversions) ──────────────────── */

  /** rows: [{ name, value, labels: [text, …] }], already in display order */
  function renderRankList(el, rows) {
    var max = Math.max.apply(null, $.map(rows, function (r) { return r.value; }));
    var $list = $(el).empty();
    $.each(rows, function (_, r) {
      $('<li class="rank-list__row"></li>').append(
        $('<span class="rank-list__name"></span>').attr('title', r.name).text(r.name),
        $('<div></div>').append($('<div class="rank-list__bar"></div>').css('width', (max > 0 ? r.value / max * 100 : 0) + '%')),
        $.map(r.labels, function (label) { return $('<span class="rank-list__value"></span>').text(label)[0]; })
      ).appendTo($list);
    });
  }

  /** pages: topPages rows of the calculators-tools API, most visited first */
  SI.renderTopPages = function (pages) {
    var rows = $.grep($.isArray(pages) ? pages : [], function (p) { return isNum(p.visits); });
    renderRankList('#top-pages-list', $.map(rows, function (p) {
      return {
        name: SI.pagePath(p.pageName),
        value: p.visits,
        labels: [whole(p.visits), isNum(p.conversionRate) ? percent(p.conversionRate) : '\u2013']
      };
    }));
  };

  /** channels: channelPerformance rows of the channel-campaign-geo API */
  SI.renderChannelConversions = function (channels) {
    var rows = $.grep($.isArray(channels) ? channels : [], function (c) {
      return typeof c.conversionRate === 'number' && isFinite(c.conversionRate);
    });
    rows.sort(function (a, b) { return b.conversionRate - a.conversionRate; });
    renderRankList('#channel-conversions-list', $.map(rows, function (c) {
      return { name: c.channel, value: c.conversionRate, labels: [percent(c.conversionRate)] };
    }));
  };

  $(function () {
    if (!$('#ytd-list').length) return;

    renderYtd({});   // the rows with "–" under the shimmer, so the card keeps its size while loading
    SI.ytdPerformance.load();
    $(document).on('si:daterange', function () {
      latestYtdRequest++; // a reply for the old dates must not replace the new ones
      setYtdLoading(true);
      clearTimeout(ytdTimer);
      ytdTimer = setTimeout(SI.ytdPerformance.load, 300);
    });

    SI.onView('executive-summary', drawMonthly);
    $(document).on('si:daterange', drawMonthly);
  });
})(jQuery);
