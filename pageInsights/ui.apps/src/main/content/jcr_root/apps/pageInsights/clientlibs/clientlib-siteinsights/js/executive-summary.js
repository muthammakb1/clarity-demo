/**
 * Executive Summary — Monthly Performance, YTD Performance, Top 10 Pages and
 * Conversions by marketing channel.
 * Monthly Performance loads /bin/analytics/monthly-performance for the calendar's "from" date:
 * that month and the two months before it.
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

  /* ─── Monthly Performance API ──────────────────────────────────────────── */

  var MONTHLY_API_PATH = '/bin/analytics/monthly-performance';
  var latestMonthlyRequest = 0;
  var monthlyTimer = null;
  var monthlyMonths = [];   // the API's months, newest first ([] before it loads or when it failed)

  // The card's charts; key: field of each month in the API
  var MONTHLY = [
    { el: '#monthly-visits-chart', unit: 'visits', key: 'visits' },
    { el: '#monthly-visitors-chart', unit: 'unique visitors', key: 'uniqueVisitors' },
    { el: '#monthly-forms-chart', unit: 'form submits', key: 'formSubmits' }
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

  function monthName(date, withYear) {
    return date.toLocaleDateString('en-US', withYear ? { month: 'short', year: 'numeric' } : { month: 'short' });
  }

  /* ─── Monthly Performance ──────────────────────────────────────────────── */

  // "2026-11" -> 1 Nov 2026, local time
  function parseMonth(s) {
    var p = String(s || '').split('-');
    return p.length === 2 ? new Date(+p[0], p[1] - 1, 1) : null;
  }

  function drawMonthly() {
    var months = $.map(monthlyMonths, function (m) {
      var date = parseMonth(m.month);
      return date ? $.extend({ date: date }, m) : null;   // $.map leaves out the nulls
    });

    if (!months.length) {   // not loaded or failed: no bars rather than old ones
      $('#monthly-range').text('');
      $.each(MONTHLY, function (_, metric) {
        var observer = $(metric.el).data('siBarObserver');   // would redraw the old bars on a resize
        if (observer) observer.disconnect();
        $(metric.el).removeData('siBarObserver').empty();
      });
      return;
    }

    var newest = months[0].date, oldest = months[months.length - 1].date;
    var sameYear = oldest.getFullYear() === newest.getFullYear();
    $('#monthly-range').text(monthName(oldest, !sameYear) + ' \u2013 ' + monthName(newest, true));

    $.each(MONTHLY, function (_, metric) {
      SI.charts.bar(metric.el, $.map(months, function (m, i) {
        var value = isNum(m[metric.key]) ? m[metric.key] : 0;
        return {
          name: monthName(m.date),
          value: value,
          color: SI.charts.MONTH_COLORS[i],
          title: monthName(m.date, true) + ': ' + whole(value) + ' ' + metric.unit
        };
      }), { valueLabel: whole, barWidth: 36 });   // full numbers: 1,264,772
    });
  }

  function setMonthlyLoading(loading) {
    $('.monthly-performance .si-loading-skeleton').prop('hidden', !loading);
  }

  SI.monthlyPerformance = {
    load: function () {
      var request = ++latestMonthlyRequest;
      setMonthlyLoading(true);

      return $.ajax({
        url: MONTHLY_API_PATH,
        method: 'GET',
        dataType: 'json',
        data: { start: SI.dateRange.get().startDate }
      }).done(function (data) {
        if (request !== latestMonthlyRequest) return; // a newer date range superseded this one
        var months = data && data.monthlyPerformance && data.monthlyPerformance.months;
        monthlyMonths = $.isArray(months) ? months : [];
        drawMonthly();
        setMonthlyLoading(false);
      }).fail(function (xhr) {
        if (request !== latestMonthlyRequest) return;
        if (window.console) console.error('[Monthly Performance API]', xhr.status, xhr.statusText);
        monthlyMonths = [];
        drawMonthly();
        setMonthlyLoading(false);
        if (SI.toast && SI.toast.error) SI.toast.error('Could not load monthly performance data.');
      });
    }
  };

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
  var YTD_MONTHLY_UNIQUES_NOTE = ' Monthly Unique Visitors adds up each month\'s unique visitors, so someone' +
    ' who visits in more than one month is counted in each of those months.';

  /** d: ytdPerformance of the API ({} before it loads or when it failed) */
  function renderYtd(d) {
    var current = d.currentYear || {}, last = d.lastYear || {}, change = d.change || {};
    var $info = $('.ytd-performance .login-data-card__info-wrap');
    if (ytdTooltip === null) ytdTooltip = $info.attr('data-tooltip') || '';
    var now = periodText(current), before = periodText(last);
    $info.attr('data-tooltip', now && before
      ? now + ' compared with ' + before + '. Each metric has its own scale.' + YTD_MONTHLY_UNIQUES_NOTE
      : ytdTooltip);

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

  /** rows: [{ name, value, labels: [text, …], href? }], already in display order.
   *  With href, the name opens that page in a new tab. */
  function renderRankList(el, rows) {
    var max = Math.max.apply(null, $.map(rows, function (r) { return r.value; }));
    var $list = $(el).empty();
    $.each(rows, function (_, r) {
      var $name = r.href
        ? $('<a class="rank-list__name" target="_blank" rel="noopener noreferrer"></a>')
            .attr({ href: r.href, title: r.name + ' (opens ' + r.href + ' in a new tab)' })
        : $('<span class="rank-list__name"></span>').attr('title', r.name);
      $('<li class="rank-list__row"></li>').append(
        $name.text(r.name),
        $('<div></div>').append($('<div class="rank-list__bar"></div>').css('width', (max > 0 ? r.value / max * 100 : 0) + '%')),
        $.map(r.labels, function (label) { return $('<span class="rank-list__value"></span>').text(label)[0]; })
      ).appendTo($list);
    });
  }

  /** pages: topPages rows of the calculators-tools API, most visited first */
  SI.renderTopPages = function (pages) {
    var rows = $.grep($.isArray(pages) ? pages : [], function (p) { return isNum(p.visits); });
    renderRankList('#top-pages-list', $.map(rows, function (p) {
      var path = SI.pagePath(p.pageName);
      return {
        name: path,
        href: SI.prodPageUrl(path),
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

    SI.monthlyPerformance.load();
    $(document).on('si:daterange', function () {
      latestMonthlyRequest++; // a reply for the old dates must not replace the new ones
      setMonthlyLoading(true);
      clearTimeout(monthlyTimer);
      monthlyTimer = setTimeout(SI.monthlyPerformance.load, 300);
    });
  });
})(jQuery);
