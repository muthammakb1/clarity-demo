/**
 * Site Insights — shared behaviour for every page (jQuery).
 *
 *  - Sidebar collapse / expand (state remembered across visits); on phones and
 *    tablets it is a slide-in menu instead
 *  - Sidebar tabs switch the visible view in-page (URL never changes)
 *  - Date range picker (presets + custom From/To; shared across pages)
 *  - KPI "loading" shimmer whenever the date range changes
 *  - Toast notifications (react-hot-toast look & motion)
 *  - "Download Report" → multi-page A4 PDF of the current page
 *
 * All data on the site is hardcoded — nothing here calls an API.
 */
(function ($) {
  'use strict';

  var SI = (window.SI = window.SI || {});

  var STORAGE_SIDEBAR = 'si-sidebar-collapsed';
  var STORAGE_RANGE   = 'si-date-range';
  var DEBOUNCE_MS     = 400;   // same debounce the original applied before re-querying
  var PDF_WIDTH       = 1440;  // page width used for a report made on a phone or tablet
  var MOBILE_MENU     = window.matchMedia('(max-width: 1000px)');   // same limit as responsive.css

  function storageGet(store, key) {
    try { return window[store].getItem(key); } catch (e) { return null; }
  }
  function storageSet(store, key, value) {
    try { window[store].setItem(key, value); } catch (e) { /* storage unavailable */ }
  }

  /* ─── Date helpers ─────────────────────────────────────────────────────── */

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function toISO(d) {
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function parseISO(iso) {
    var p = iso.split('-');
    return new Date(+p[0], +p[1] - 1, +p[2]);
  }

  function addDays(d, n) {
    var r = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    r.setDate(r.getDate() + n);
    return r;
  }

  /** "2026-11-25" → "Nov 25, 2026" */
  function formatDate(iso) {
    if (!iso) return '';
    return parseISO(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  }

  function presetRange(preset) {
    var today = new Date();
    today = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    switch (preset) {
      case 'last7':  return { startDate: toISO(addDays(today, -7)),  endDate: toISO(today) };
      case 'last30': return { startDate: toISO(addDays(today, -30)), endDate: toISO(today) };
      case 'last90': return { startDate: toISO(addDays(today, -90)), endDate: toISO(today) };
      case 'thisMonth':
        return { startDate: toISO(new Date(today.getFullYear(), today.getMonth(), 1)), endDate: toISO(today) };
      case 'lastMonth':
        return {
          startDate: toISO(new Date(today.getFullYear(), today.getMonth() - 1, 1)),
          endDate:   toISO(new Date(today.getFullYear(), today.getMonth(), 0))
        };
    }
    return null;
  }

  /* ─── Date range state (kept for the browser session, like the SPA) ──── */

  SI.dateRange = (function () {
    var range = null;
    var saved = storageGet('sessionStorage', STORAGE_RANGE);
    if (saved) {
      try { range = JSON.parse(saved); } catch (e) { range = null; }
    }
    if (!range || !range.startDate || !range.endDate) range = presetRange('last30');

    return {
      get: function () { return { startDate: range.startDate, endDate: range.endDate }; },
      set: function (startDate, endDate) {
        if (!startDate || !endDate) return;
        if (startDate === range.startDate && endDate === range.endDate) return;
        range = { startDate: startDate, endDate: endDate };
        storageSet('sessionStorage', STORAGE_RANGE, JSON.stringify(range));
        $(document).trigger('si:daterange', [SI.dateRange.get()]);
      },
      setPreset: function (preset) {
        var r = presetRange(preset);
        if (r) this.set(r.startDate, r.endDate);
      }
    };
  })();

  SI.formatDate = formatDate;

  /** First day of the selected "From" month and of the months before it, newest first. */
  SI.recentMonths = function (count) {
    var from = parseISO(SI.dateRange.get().startDate);
    var months = [];
    for (var i = 0; i < count; i++) months.push(new Date(from.getFullYear(), from.getMonth() - i, 1));
    return months;
  };

  /** Adobe page name as a path: "in::colour-catalogue:grey-wall-colours" -> "/colour-catalogue/grey-wall-colours" */
  SI.pagePath = function (raw) {
    var p = String(raw || '').replace(/^in::\s*/, '').replace(/:/g, '/');
    return p.charAt(0) === '/' ? p : '/' + p;
  };

  /** Path from SI.pagePath as the live page: "/colour-catalogue" -> "https://www.asianpaints.com/colour-catalogue.html".
   *  The home page "/" stays "https://www.asianpaints.com/" ("/.html" does not exist). */
  SI.prodPageUrl = function (path) {
    var p = String(path || '/').replace(/\/+/g, '/').replace(/\/$/, '');
    if (!p) return 'https://www.asianpaints.com/';
    if (!/\.html$/i.test(p)) p += '.html';
    return 'https://www.asianpaints.com' + encodeURI(p);
  };

  /* ─── Sidebar ──────────────────────────────────────────────────────────── */

  function initSidebar() {
    var $html    = $(document.documentElement);
    var $layout  = $('.dashboard-layout');
    var $sidebar = $('.sidebar');
    var $notch   = $('.sidebar__notch');
    var $items   = $sidebar.find('.sidebar__nav-item');

    function apply(collapsed) {
      $html.toggleClass('si-sidebar-collapsed', collapsed);
      $layout.toggleClass('dashboard-layout--sidebar-collapsed', collapsed);
      $sidebar.toggleClass('sidebar--collapsed', collapsed);
      $notch.attr('aria-label', collapsed ? 'Expand sidebar' : 'Collapse sidebar');
      // Tooltip with the label only while the labels are hidden
      $items.each(function () {
        var $it = $(this);
        if (collapsed) $it.attr('title', $it.data('label'));
        else $it.removeAttr('title');
      });
    }

    apply($html.hasClass('si-sidebar-collapsed'));

    $notch.on('click', function () {
      var collapsed = !$sidebar.hasClass('sidebar--collapsed');
      apply(collapsed);
      storageSet('localStorage', STORAGE_SIDEBAR, collapsed ? '1' : '0');
    });
  }

  /* ─── Slide-in menu (phones and tablets) ───────────────────────────────── */

  function initMobileMenu() {
    var $html = $(document.documentElement);
    var $open = $('.header__menu-btn');

    function isOpen() { return $html.hasClass('si-menu-open'); }

    function setOpen(open) {
      if (open === isOpen()) return;
      $html.toggleClass('si-menu-open', open);
      $open.attr('aria-expanded', open ? 'true' : 'false');
      if (MOBILE_MENU.matches) (open ? $('.sidebar__close') : $open).trigger('focus');
    }

    $open.on('click', function () { setOpen(true); });
    $('.sidebar__close, .sidebar-backdrop').on('click', function () { setOpen(false); });
    $('.sidebar').on('click', '.sidebar__nav-item[data-view]', function () { setOpen(false); });
    $(document).on('keydown', function (e) { if (e.key === 'Escape') setOpen(false); });
    MOBILE_MENU.addEventListener('change', function () { setOpen(false); });
  }

  /* ─── Views (sidebar tabs) ─────────────────────────────────────────────── */
  // Every section lives on the same AEM page as a <main class="si-view">.
  // The sidebar only swaps which one is visible — the URL never changes.

  var viewInits = {};   // view → [fn] waiting for the view's first show
  var viewShown = {};   // view → true once it has been visible
  var currentView = null;

  /**
   * Run fn the first time `view` is visible (immediately if it already is).
   * Charts measure their container, so they must not render while hidden.
   */
  SI.onView = function (view, fn) {
    if (viewShown[view]) { fn(); return; }
    (viewInits[view] = viewInits[view] || []).push(fn);
  };

  SI.showView = function (view) {
    var $views = $('.si-view');
    var $target = $views.filter('[data-view="' + view + '"]');
    if (!$target.length || view === currentView) return;
    currentView = view;

    $views.prop('hidden', true);
    $target.prop('hidden', false);

    $('.sidebar__nav-item[data-view]').each(function () {
      var active = $(this).data('view') === view;
      $(this).toggleClass('sidebar__nav-item--active', active);
      if (active) $(this).attr('aria-current', 'page');
      else $(this).removeAttr('aria-current');
    });

    $('.header__title').text($target.attr('data-title') || '');
    $('.header__subtitle').text($target.attr('data-subtitle') || '');
    $('.site-insights').attr('data-page', view);

    var first = !viewShown[view];
    viewShown[view] = true;
    if (first) {
      $.each(viewInits[view] || [], function (_, fn) { fn(); });
      viewInits[view] = [];
    } else {
      // Size-dependent charts may have missed a resize while hidden
      $(window).trigger('resize');
    }
    $('.dashboard-layout__main').scrollTop(0);
    window.scrollTo(0, 0);
    $(document).trigger('si:viewchange', [view]);
  };

  function initViews() {
    $('.sidebar').on('click', '.sidebar__nav-item[data-view]', function (e) {
      e.preventDefault();
      SI.showView($(this).data('view'));
    });
    var initial = $('.sidebar__nav-item--active[data-view]').data('view') ||
                  $('.si-view').first().data('view');
    SI.showView(initial);
  }

  /* ─── Date range picker ────────────────────────────────────────────────── */

  function initDatePicker() {
    var $drp     = $('.drp');
    var $trigger = $drp.find('.drp__trigger');
    var $panel   = $drp.find('.drp__panel');
    var $label   = $drp.find('.drp__label');
    var $start   = $drp.find('.drp__input--start');
    var $end     = $drp.find('.drp__input--end');

    function render() {
      var r = SI.dateRange.get();
      $label.text(formatDate(r.startDate) + ' – ' + formatDate(r.endDate));
      $start.val(r.startDate).attr('max', r.endDate);
      $end.val(r.endDate).attr('min', r.startDate);
    }

    function setOpen(open) {
      $drp.toggleClass('drp--open', open);
      $trigger.attr('aria-expanded', open ? 'true' : 'false');
      $panel.prop('hidden', !open);
    }

    $trigger.on('click', function () {
      setOpen(!$drp.hasClass('drp--open'));
    });

    // Close on outside click
    $(document).on('mousedown', function (e) {
      if ($drp.hasClass('drp--open') && !$.contains($drp[0], e.target) && $drp[0] !== e.target) {
        setOpen(false);
      }
    });

    $drp.on('click', '.drp__preset-btn', function () {
      SI.dateRange.setPreset($(this).data('preset'));
      setOpen(false);
    });

    $start.on('change', function () {
      SI.dateRange.set(this.value, SI.dateRange.get().endDate);
    });
    $end.on('change', function () {
      SI.dateRange.set(SI.dateRange.get().startDate, this.value);
    });

    // Typing is blocked — only the native calendar picker can change the dates
    $start.add($end).on('keydown', function (e) {
      if (e.key !== 'Tab') e.preventDefault();
    });

    $(document).on('si:daterange', render);
    render();
  }

  /* ─── KPI loading shimmer ──────────────────────────────────────────────── */
  // The original fetched these tiles from Adobe Analytics and showed a shimmer
  // while loading. Values are hardcoded here; the shimmer timing is kept.

  function initKpiLoading() {
    var $live = $('.kpi-card[data-live="true"]');
    if (!$live.length) return;

    var debounceTimer = null;
    var latestLoad = 0;

    function setLoading(loading) {
      $live.find('.kpi-card__value-shimmer').prop('hidden', !loading);
      $live.find('.kpi-card__value').prop('hidden', loading);
    }

    // SI.siteInsights (site-insights-api.js) calls the traffic-insights API and
    // SI.searchInsights (search-insights.js) calls the search-insights API;
    // the shimmer shows on every live tile until both settle.
    function load() {
      var current = ++latestLoad;
      setLoading(true);
      var done = function () { if (current === latestLoad) setLoading(false); };
      var calls = [];
      if (SI.siteInsights) calls.push(SI.siteInsights.load());
      if (SI.searchInsights) calls.push(SI.searchInsights.load());
      if (calls.length) $.when.apply($, calls).always(done);
      else done();
    }

    load(); // initial page load

    $(document).on('si:daterange', function () {
      latestLoad++; // a reply for the old dates must not end the shimmer
      setLoading(true);
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(load, DEBOUNCE_MS);
    });
  }

  /* ─── Toasts ───────────────────────────────────────────────────────────── */

  SI.toast = (function () {
    var DURATION = 3000;

    function iconHtml(type) {
      if (type === 'loading') return '<div class="toast__spinner"></div>';
      return '<div class="toast__status toast__status--' + type + '"></div>';
    }

    function dismiss($t) {
      clearTimeout($t.data('timer'));
      $t.addClass('toast--leaving');
      setTimeout(function () { $t.remove(); }, 400);
    }

    function update($t, type, message) {
      $t.find('.toast__icon').html(iconHtml(type));
      $t.find('.toast__message').text(message);
      $t.attr('role', type === 'error' ? 'alert' : 'status');
      clearTimeout($t.data('timer'));
      if (type !== 'loading') {
        $t.data('timer', setTimeout(function () { dismiss($t); }, DURATION));
      }
    }

    function show(type, message) {
      var $t = $('<div class="toast"><div class="toast__icon"></div><div class="toast__message"></div></div>');
      $('.toaster').append($t);
      update($t, type, message);
      return $t;
    }

    return {
      success: function (m) { return show('success', m); },
      error:   function (m) { return show('error', m); },
      loading: function (m) { return show('loading', m); },
      /** Same API shape as react-hot-toast's toast.promise */
      promise: function (promise, msgs) {
        var $t = show('loading', msgs.loading);
        return promise.then(function (v) {
          update($t, 'success', msgs.success);
          return v;
        }, function (err) {
          update($t, 'error', msgs.error);
          throw err;
        });
      }
    };
  })();

  /* ─── Download Report (PDF) ────────────────────────────────────────────── */

  function initDownload() {
    var busy = false;

    $('.header__download-btn').on('click', function () {
      if (busy) return;
      // Capture only the view that is currently on screen
      var element = document.querySelector('.dashboard-layout__content:not([hidden])');
      if (!element || !window.html2canvas || !window.jspdf) {
        SI.toast.error('Download failed. Please try again.');
        return;
      }
      busy = true;
      var title = $.trim($('.header__title').text());

      // Expand scroll-clipped containers so the capture contains everything
      function expandScrollables() {
        var saved = [];
        $(element).find('*').each(function () {
          var oy = window.getComputedStyle(this).overflowY;
          if (oy === 'auto' || oy === 'scroll') {
            saved.push({ el: this, maxHeight: this.style.maxHeight, overflowY: this.style.overflowY });
            this.style.maxHeight = 'none';
            this.style.overflowY = 'visible';
          }
        });
        return saved;
      }
      function restoreScrollables(saved) {
        $.each(saved, function (_, s) {
          s.el.style.maxHeight = s.maxHeight;
          s.el.style.overflowY = s.overflowY;
        });
      }

      var options = { scale: 1.5, useCORS: true, logging: false };
      if (MOBILE_MENU.matches) {
        // The report always has the desktop layout, also when made on a phone
        options.windowWidth = PDF_WIDTH;
        options.onclone = function (doc) {
          // html2canvas copies the phone's sizes onto each chart; let them fill the wider cards
          $(doc).find('.kpi-card__spark svg').css('width', '100%');
          $(doc).find('.top-cities-map__svg').css({ width: '100%', height: 'auto' });
          $(doc).find('.si-chart--bar, .si-chart--area').css({ width: '100%', height: '100%' });
        };
      }

      var saved = expandScrollables();
      var job = window.html2canvas(element, options)
        .then(function (canvas) {
          restoreScrollables(saved);
          var imgData   = canvas.toDataURL('image/png');
          var pdf       = new window.jspdf.jsPDF('p', 'mm', 'a4');
          var pageWidth  = pdf.internal.pageSize.getWidth();
          var pageHeight = pdf.internal.pageSize.getHeight();
          var imgWidth  = pageWidth;
          var imgHeight = (canvas.height * imgWidth) / canvas.width;
          var heightLeft = imgHeight;
          var position = 0;

          pdf.addImage(imgData, 'PNG', 0, position, imgWidth, imgHeight);
          heightLeft -= pageHeight;
          while (heightLeft > 0) {
            position = heightLeft - imgHeight;
            pdf.addPage();
            pdf.addImage(imgData, 'PNG', 0, position, imgWidth, imgHeight);
            heightLeft -= pageHeight;
          }
          pdf.save(title.replace(/\s+/g, '-').toLowerCase() + '-report.pdf');
        }, function (err) {
          restoreScrollables(saved);
          throw err;
        });

      SI.toast.promise(job, {
        loading: 'Generating PDF…',
        success: 'Report downloaded successfully!',
        error:   'Download failed. Please try again.'
      }).then(null, function (err) {
        if (window.console) console.error('[Download Report]', err);
      }).then(function () { busy = false; });
    });
  }

  /* ─── Boot ─────────────────────────────────────────────────────────────── */

  $(function () {
    initSidebar();
    initMobileMenu();
    initViews();
    initDatePicker();
    initKpiLoading();
    initDownload();

    // Re-enable transitions once the initial state is painted
    window.requestAnimationFrame(function () {
      window.requestAnimationFrame(function () {
        $(document.documentElement).removeClass('si-preload');
      });
    });
  });
})(jQuery);
