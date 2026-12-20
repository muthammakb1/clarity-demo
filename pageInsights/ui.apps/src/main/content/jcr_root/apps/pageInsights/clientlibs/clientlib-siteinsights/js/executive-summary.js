/**
 * Executive Summary — Monthly Performance, YTD Performance, Top 10 Pages and
 * Conversions by marketing channel. All four use dummy data until their API is
 * defined; Monthly Performance already follows the date picker.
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

  var YTD = [
    { name: 'Visits',          current: 10621681, last: 10231589 },
    { name: 'Unique Visitors', current: 6537490,  last: 6202958 },
    { name: 'Form Submits',    current: 307453,   last: 277588 },
    { name: 'Conversion Rate', current: 2.89,     last: 2.71, isRate: true }
  ];

  var TOP_PAGES = [
    { page: '/campaign/page-1',   visits: 676700, rate: 0 },
    { page: '/campaign/page-2',   visits: 612306, rate: 0.01 },
    { page: '/campaign/page-3',   visits: 359068, rate: 0.04 },
    { page: '/colour-catalogue',  visits: 286123, rate: 0.61 },
    { page: '/',                  visits: 205330, rate: 1.66 },
    { page: '/campaign/page-4',   visits: 200761, rate: 7.66 },
    { page: '/home-painting',     visits: 106273, rate: 5.76 },
    { page: '/campaign/page-5',   visits: 92542,  rate: 0.01 },
    { page: '/search-results',    visits: 91928,  rate: 0.38 },
    { page: '/campaign/page-6',   visits: 90715,  rate: 3.02 }
  ];

  var CHANNEL_CONVERSIONS = [
    { channel: 'Affiliates',        rate: 0.02 },
    { channel: 'Natural Search',    rate: 2.49 },
    { channel: 'Paid Search',       rate: 6.17 },
    { channel: 'Social Media',      rate: 1.28 },
    { channel: 'Direct',            rate: 2.20 },
    { channel: 'Email',             rate: 2.96 },
    { channel: 'Internal',          rate: 5.20 },
    { channel: 'Display',           rate: 2.06 },
    { channel: 'Referring Domains', rate: 9.69 },
    { channel: 'Social Networks',   rate: 2.97 }
  ];

  /* ─── Formatting ───────────────────────────────────────────────────────── */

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
        $('<div class="user-intent-card__bar"></div>').addClass(fill).css('width', value / max * 100 + '%')
      ),
      $('<span class="user-intent-card__value"></span>').text(label)
    );
  }

  function renderYtd() {
    var $list = $('#ytd-list').empty();
    $.each(YTD, function (_, m) {
      var max = Math.max(m.current, m.last);
      var format = m.isRate ? percent : whole;
      var diff = m.current - m.last;
      var change = m.isRate ? Math.abs(diff).toFixed(2) + ' pts' : Math.abs(diff / m.last * 100).toFixed(1) + '%';
      $('<li class="user-intent-card__row"></li>').append(
        $('<span class="user-intent-card__name"></span>').text(m.name),
        $('<div class="user-intent-card__bars"></div>').append(
          ytdBar(m.current, max, 'ytd-performance__fill--current', format(m.current)),
          ytdBar(m.last, max, 'ytd-performance__fill--last', format(m.last))
        ),
        $('<span class="ytd-performance__delta"></span>')
          .toggleClass('ytd-performance__delta--down', diff < 0)
          .attr('aria-label', (diff < 0 ? 'Down ' : 'Up ') + change + ' on last year')
          .text((diff < 0 ? '\u25BC ' : '\u25B2 ') + change)
      ).appendTo($list);
    });
  }

  /* ─── Ranked bars (Top 10 Pages, channel conversions) ──────────────────── */

  /** rows: [{ name, value, labels: [text, …] }], already in display order */
  function renderRankList(el, rows) {
    var max = Math.max.apply(null, $.map(rows, function (r) { return r.value; }));
    var $list = $(el).empty();
    $.each(rows, function (_, r) {
      $('<li class="rank-list__row"></li>').append(
        $('<span class="rank-list__name"></span>').attr('title', r.name).text(r.name),
        $('<div></div>').append($('<div class="rank-list__bar"></div>').css('width', r.value / max * 100 + '%')),
        $.map(r.labels, function (label) { return $('<span class="rank-list__value"></span>').text(label)[0]; })
      ).appendTo($list);
    });
  }

  $(function () {
    if (!$('#ytd-list').length) return;

    renderYtd();
    renderRankList('#top-pages-list', $.map(TOP_PAGES, function (p) {
      return { name: p.page, value: p.visits, labels: [whole(p.visits), percent(p.rate)] };
    }));
    renderRankList('#channel-conversions-list', $.map(
      CHANNEL_CONVERSIONS.slice().sort(function (a, b) { return b.rate - a.rate; }),
      function (c) { return { name: c.channel, value: c.rate, labels: [percent(c.rate)] }; }
    ));

    SI.onView('executive-summary', drawMonthly);
    $(document).on('si:daterange', drawMonthly);
  });
})(jQuery);
