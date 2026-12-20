/**
 * Channel, Campaign & GEO — loads /bin/analytics/channel-campaign-geo for the
 * selected date range and fills Channel Performance, Top Campaigns and the
 * AI Traffic Data card, plus the Executive Summary's "Conversions - Marketing
 * Channels" card, which shows the same channel data.
 */
(function ($) {
  'use strict';

  var SI = (window.SI = window.SI || {});
  var API_PATH = '/bin/analytics/channel-campaign-geo';
  var latestRequest = 0;

  // referrer host keyword -> data-ai key of the brand icon in #ai-source-icons
  var AI_BRANDS = [
    { re: /chatgpt|openai/i, key: 'chatgpt' },
    { re: /gemini|bard/i, key: 'gemini' },
    { re: /claude|anthropic/i, key: 'claude' },
    { re: /perplexity/i, key: 'perplexity' },
    { re: /copilot|bing/i, key: 'copilot' }
  ];

  function isNum(v) { return typeof v === 'number' && isFinite(v); }

  function trimZero(s) { return s.replace(/\.0$/, ''); }

  function compact(v) {
    if (!isNum(v)) return '';
    if (v >= 1e6) return trimZero((v / 1e6).toFixed(1)) + 'M';
    if (v >= 1e3) return trimZero((v / 1e3).toFixed(1)) + 'K';
    return String(Math.round(v));
  }

  function whole(v) {
    return isNum(v) ? Math.round(v).toLocaleString('en-US') : '';
  }

  function pct1(v) {
    return isNum(v) ? trimZero(v.toFixed(1)) + '%' : '';
  }

  function pct2(v) {
    return isNum(v) ? v.toFixed(2) + '%' : '';
  }

  // "https://www.chatgpt.com/" -> "chatgpt.com"
  function sourceLabel(raw) {
    return String(raw || '').replace(/^[a-z]+:\/\//i, '').replace(/^www\./i, '').replace(/\/+$/, '');
  }

  function sourceIcon(label) {
    var key = null;
    $.each(AI_BRANDS, function (_, b) { if (b.re.test(label)) { key = b.key; return false; } });
    var tmpl = document.getElementById('ai-source-icons');
    if (key && tmpl && tmpl.content) {
      var icon = tmpl.content.querySelector('[data-ai="' + key + '"]');
      if (icon) return $(icon.cloneNode(true));
    }
    return $('<span class="ai-traffic-card__icon ai-traffic-card__icon--generic"></span>').text(label.charAt(0) || '?');
  }

  function td() { return $('<td class="data-table__td"></td>'); }

  function renderTable(bodySel, list, labelField) {
    var rows = $.isArray(list) ? list : [];
    var $body = $(bodySel).empty();
    $.each(rows, function (_, r) {
      $('<tr class="data-table__row"></tr>').append(
        td().text(r[labelField]),
        td().text(compact(r.visits)),
        td().text(pct1(r.bounce)),
        td().text(whole(r.leads)),
        td().text(pct1(r.conversionRate))
      ).appendTo($body);
    });
  }

  function renderAiTraffic(ai) {
    ai = ai || {};
    $('#ai-total-visits').text(compact(ai.totalAiVisits));
    $('#ai-percent-total').text(pct2(ai.percentOfTotalVisits));

    var sources = $.isArray(ai.sources) ? ai.sources : [];
    var max = 0;
    $.each(sources, function (_, s) { if (isNum(s.visits) && s.visits > max) max = s.visits; });

    var $body = $('#ai-sources-body').empty();
    $.each(sources, function (i, s) {
      var label = sourceLabel(s.source);
      var width = max > 0 && isNum(s.visits) ? (s.visits / max) * 100 : 0;
      $('<div class="ai-traffic-card__row"></div>').append(
        $('<div class="ai-traffic-card__source-info"></div>').append(
          sourceIcon(label),
          $('<span class="ai-traffic-card__source-name"></span>').attr('title', s.source).text(label)
        ),
        $('<div class="ai-traffic-card__bar-track"></div>').append(
          $('<div class="ai-traffic-card__bar-fill"></div>').css({ width: width + '%', animationDelay: (i * 120) + 'ms' })
        ),
        $('<span class="ai-traffic-card__visits"></span>').text(compact(s.visits))
      ).appendTo($body);
    });
  }

  function setLoading(loading) {
    $('#channel-performance-wrap, #top-campaigns-wrap, #ai-sources-wrap, .channel-conversions')
      .find('.si-loading-skeleton').prop('hidden', !loading);
    $('#ai-total-visits, #ai-percent-total').toggleClass('is-loading', loading);
  }

  function render(d) {
    renderTable('#channel-performance-body', d.channelPerformance, 'channel');
    SI.renderChannelConversions(d.channelPerformance);
    renderTable('#top-campaigns-body', d.topCampaigns, 'campaign');
    renderAiTraffic(d.aiTrafficData);
  }

  SI.channelCampaignGeo = {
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
        render((data && data.channelCampaignGeo) || {});
        setLoading(false);
      }).fail(function (xhr) {
        if (request !== latestRequest) return;
        if (window.console) console.error('[Channel Campaign GEO API]', xhr.status, xhr.statusText);
        render({});
        setLoading(false);
        if (SI.toast && SI.toast.error) SI.toast.error('Could not load channel & campaign data.');
      });
    }
  };

  var timer = null;
  $(function () {
    if (!$('#channel-performance-body').length) return;
    SI.channelCampaignGeo.load();
    $(document).on('si:daterange', function () {
      setLoading(true);
      clearTimeout(timer);
      timer = setTimeout(SI.channelCampaignGeo.load, 300);
    });
  });
})(jQuery);
