/**
 * Blogs Performance — loads /bin/analytics/blogs-performance for the selected
 * date range and fills the Top 10 Blogs and Top 10 Blog Categories tables.
 */
(function ($) {
  'use strict';

  var SI = (window.SI = window.SI || {});
  var API_PATH = '/bin/analytics/blogs-performance';
  var latestRequest = 0;
  var BAR_MAX_PX = 80;

  function isNum(v) { return typeof v === 'number' && isFinite(v); }

  /** One decimal, halves always up: 8,450 -> 8.5K, 8,640 -> 8.6K, 8,650 -> 8.7K.
   *  Rounds whole tenths first, because toFixed on v / 1000 turns 8,450 into 8.4K (8.45 is not exact in binary). */
  function compact(v) {
    if (!isNum(v)) return '';
    var tenthsOfK = Math.round(v / 100);
    if (tenthsOfK >= 10000) return (Math.round(v / 1e5) / 10).toFixed(1) + 'M'; // 999,950 and up: 1.0M, not 1000.0K
    if (v >= 1e3) return (tenthsOfK / 10).toFixed(1) + 'K';
    return String(Math.round(v));
  }

  function percent(v) {
    return isNum(v) ? v.toFixed(2) + '%' : '';
  }

  /** Share of category visits: one decimal, and "<0.1%" rather than "0.0%" when it is above zero */
  function share(v) {
    if (!isNum(v)) return '';
    return v > 0 && v < 0.05 ? '<0.1%' : v.toFixed(1) + '%';
  }

  function cleanTitle(t) {
    return String(t || '').replace(/^in::\s*/, '');
  }

  /** Live blog page from the page name: "blogs:wooden-ceiling-for-home" (or "blog:…") ->
   *  "https://www.asianpaints.com/blogs/wooden-ceiling-for-home.html". No "blogs:" name, no link. */
  function blogUrl(page) {
    var m = /(?:^|:)\s*blogs?\s*:\s*(.+)$/i.exec(page);
    var slug = m ? $.trim(m[1]).replace(/\.html$/i, '').replace(/^\/+|\/+$/g, '') : '';
    return slug ? 'https://www.asianpaints.com/blogs/' + encodeURI(slug) + '.html' : '';
  }

  function td() { return $('<td class="data-table__td"></td>'); }

  function renderTopBlogs(list) {
    var rows = $.isArray(list) ? list : [];
    var $body = $('#top-blogs-body').empty();
    $.each(rows, function (i, r) {
      var title = cleanTitle(r.title);
      var href = blogUrl(title);
      var $page = href
        ? $('<a class="blogs-page__title-cell" target="_blank" rel="noopener noreferrer"></a>')
            .attr({ href: href, title: title + ' (opens ' + href + ' in a new tab)' })
        : $('<span class="blogs-page__title-cell"></span>').attr('title', title);
      $('<tr class="data-table__row"></tr>').append(
        td().append($('<span class="blogs-page__rank"></span>').text(i + 1)),
        td().append($page.text(title)),
        td().text(compact(r.visits)),
        td().text(percent(r.conversion))
      ).appendTo($body);
    });
  }

  function renderCategories(list) {
    var rows = $.isArray(list) ? list : [];
    var $body = $('#top-blog-categories-body').empty();
    var max = 0;
    $.each(rows, function (_, r) { if (isNum(r.percentOfTotal) && r.percentOfTotal > max) max = r.percentOfTotal; });

    $.each(rows, function (_, r) {
      var pct = isNum(r.percentOfTotal) ? r.percentOfTotal : 0;
      var width = max > 0 ? (pct / max) * BAR_MAX_PX : 0;
      $('<tr class="data-table__row"></tr>').append(
        td().append($('<span class="blogs-page__cat-name-text"></span>').attr('title', r.category).text(r.category)),
        td().text(compact(r.visits)),
        td().append($('<span class="blogs-page__bar-cell"></span>').append(
          $('<span class="blogs-page__bar"></span>').css('width', width + 'px'),
          $('<span class="blogs-page__bar-label"></span>').text(share(r.percentOfTotal))
        )),
        td().text(percent(r.conversion))
      ).appendTo($body);
    });
  }

  function setLoading(loading) {
    $('#top-blogs-wrap, #top-blog-categories-wrap')
      .find('.si-loading-skeleton').prop('hidden', !loading);
  }

  SI.blogsPerformance = {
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
        var perf = (data && data.blogsPerformance) || {};
        renderTopBlogs(perf.topBlogs);
        renderCategories(perf.topBlogCategories);
        setLoading(false);
      }).fail(function (xhr) {
        if (request !== latestRequest) return;
        if (window.console) console.error('[Blogs Performance API]', xhr.status, xhr.statusText);
        renderTopBlogs([]);
        renderCategories([]);
        setLoading(false);
        if (SI.toast && SI.toast.error) SI.toast.error('Could not load blogs performance data.');
      });
    }
  };

  var timer = null;
  $(function () {
    if (!$('#top-blogs-body').length) return;
    SI.blogsPerformance.load();
    $(document).on('si:daterange', function () {
      setLoading(true);
      clearTimeout(timer);
      timer = setTimeout(SI.blogsPerformance.load, 300);
    });
  });
})(jQuery);
