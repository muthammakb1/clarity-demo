package com.asianpaints.core.services.impl;

import com.asianpaints.core.services.AdobeAnalyticsService;
import com.asianpaints.core.services.AdobeAnalyticsServiceConfig;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.*;
import org.apache.http.client.config.RequestConfig;
import org.apache.http.client.methods.*;
import org.apache.http.entity.ContentType;
import org.apache.http.entity.StringEntity;
import org.apache.http.impl.client.CloseableHttpClient;
import org.apache.http.impl.client.HttpClients;
import org.osgi.service.component.annotations.*;
import org.osgi.service.metatype.annotations.Designate;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.io.IOException;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@Component(service = AdobeAnalyticsService.class, immediate = true)
@Designate(ocd = AdobeAnalyticsServiceConfig.class)
public class AdobeAnalyticsServiceImpl implements AdobeAnalyticsService {

    private static final Logger log = LoggerFactory.getLogger(AdobeAnalyticsServiceImpl.class);

    // Tool Performance: only these pages are reported
    private static final List<String> TOOL_PAGES = List.of(
            "in::home-colour-guide",
            "in::resources:tools:paint-quotation-tool",
            "in::resources:tools:paint-budget-calculator",
            "in::resources:tools:waterproofing-budget-calculator",
            "in::resources:tools:interior-texture-finder-tool",
            "in::resources:tools:paint-finish-tool",
            "in::resources:tools:interior-design-solutions-calculator",
            "in::resources:tools:wood-finish-selection-tool",
            "in::resources:tools:kitchen-cost-calculator");

    // Each tool type has its own start and submit event. Same order in both lists:
    // paint calculators, colour guide, paint finish, wood finish, texture finder, kitchen cost
    private static final List<String> TOOL_START_METRICS = List.of("metrics/event301", "metrics/event14",
            "metrics/event350", "metrics/event341", "metrics/event62", "metrics/event374");
    private static final List<String> TOOL_SUBMIT_METRICS = List.of("metrics/event303", "metrics/event15",
            "metrics/event352", "metrics/event342", "metrics/event63", "metrics/event376");
    private static final String TOOL_SEGMENT_ID = "s200000889_6b2802b32e7ca026e356bc59";
    // Total conversions - Organic: both segments are applied together
    private static final List<String> ORGANIC_SEGMENT_IDS = List.of(
            "s200000889_5afecadd311b652145580ad7", "s200000889_669f772d7380410156434b99");
    // YTD Performance: both segments are applied together
    private static final List<String> YTD_SEGMENT_IDS = List.of(
            "s200000889_5afecadd311b652145580ad7", "s200000889_669f772d7380410156434b99");
    // Longest part of a YTD period Adobe is asked for in one report (see fetchYtdPeriod)
    private static final int YTD_PART_MONTHS = 3;
    // Reports with both YTD segments can outlast the usual read timeout (25 s seen for 3 months)
    private static final int YTD_SOCKET_TIMEOUT_MS = 90_000;
    private static final long YTD_CACHE_MS = 6 * 60 * 60 * 1000L;
    // Monthly Performance: the "from" date's month and the months before it
    private static final int MONTHLY_MONTHS = 3;

    // Form submissions on mini form: only these pages are reported, each under its form label
    private static final String[][] MINI_FORMS = {
            {"PQC", "in::resources:tools:paint-quotation-tool"},
            {"WBC", "in::resources:tools:waterproofing-budget-calculator"}};
    private static final String MINI_FORM_SEGMENT_ID = "s200000889_6b280d0feca7fe230ad5b8a3";

    // Top Cities by Users: visits from India only
    private static final String INDIA_SEGMENT_ID = "s200000889_6b280e61c78a4968661bf492";

    private final ObjectMapper mapper = new ObjectMapper();
    private CloseableHttpClient http;
    private ExecutorService executor;
    private ExecutorService ytdExecutor;
    private final Map<String, CachedYtd> ytdCache = new ConcurrentHashMap<>();
    private volatile AdobeAnalyticsServiceConfig cfg;

    // Token cache
    private volatile String accessToken;
    private volatile long tokenExpiresAtMs;

    @Activate
    @Modified
    protected void activate(AdobeAnalyticsServiceConfig cfg) {
        this.cfg = cfg;
        RequestConfig rc = RequestConfig.custom()
                .setConnectTimeout(cfg.connect_timeout_ms())
                .setSocketTimeout(cfg.socket_timeout_ms())
                .build();
        this.http = HttpClients.custom()
                .setDefaultRequestConfig(rc)
                .setMaxConnPerRoute(4)
                .setMaxConnTotal(8)
                .build();
        if (this.executor != null) this.executor.shutdown();
        this.executor = Executors.newFixedThreadPool(4);
        if (this.ytdExecutor != null) this.ytdExecutor.shutdown();
        // 3 of the 4 connections to Adobe at most, so the other cards are not held up by the YTD parts
        this.ytdExecutor = Executors.newFixedThreadPool(3);
        ytdCache.clear();   // the settings (e.g. report suite) may have changed
        log.info("AdobeAnalyticsService activated. Reports endpoint={}", cfg.reports_endpoint());
    }

    @Deactivate
    protected void deactivate() {
        if (executor != null) executor.shutdown();
        if (ytdExecutor != null) ytdExecutor.shutdown();
        try {
            if (http != null) http.close();
        } catch (IOException e) {
            log.warn("Error closing HttpClient", e);
        }
    }

    // Backward compatible method (optional)
    @Override
    public ObjectNode fetchPageInsightsMetrics(String start, String end, String pageUrl,
                                               String isCampaign, String isCampaignPdf , String isOrganic) throws Exception {

        requireNonBlank(cfg.api_key(), "api_key");
        requireNonBlank(cfg.client_id(), "client_id");
        requireNonBlank(cfg.client_secret(), "client_secret");
        requireNonBlank(cfg.company_id(), "company_id");
        requireNonBlank(cfg.rsid(), "rsid");
        requireNonBlank(cfg.evar_id(), "evar_id");

        if (pageUrl == null || pageUrl.isBlank()) {
            throw new IllegalArgumentException("pageUrl is required");
        }

        final String dateRange = buildDateRange(
                nullTo(cfg.default_start_date(), start),
                nullTo(cfg.default_end_date(), end));

        final String token = getAccessToken();

        final String reportsUrl = cfg.reports_endpoint();
        final String apiKey = cfg.api_key();
        final String companyId = cfg.company_id();

        // MAIN metrics request (updated to match Node.js)
        ObjectNode mainBody = buildMainRequestBody(
                dateRange, pageUrl, isCampaign,
                cfg.rsid(), cfg.evar_id(),
                cfg.mobile_segment_id(), cfg.nonmobile_segment_id(),
                cfg.faqs_click_segment_id() , isOrganic
        );

        JsonNode main = postJson(reportsUrl, mainBody, token, apiKey, companyId);
        MetricsAccumulator acc = parseMainMetrics(main);

        // PEAK HOUR request (same)
        ObjectNode peakBody = buildPeakHourRequestBody(dateRange, cfg.rsid());
        try {
            JsonNode peak = postJson(reportsUrl, peakBody, token, apiKey, companyId);
            acc.peakTrafficHourLabel = computePeakHourLabel(peak);
        } catch (Exception ex) {
            log.warn("Peak hour request failed: {}", ex.toString());
        }

        // PDF Download report (NEW, optional)
        ArrayNode pdfData = mapper.createArrayNode();
        if ("true".equalsIgnoreCase(isCampaignPdf)) {
            try {
                ObjectNode pdfBody = buildPdfDownloadRequestBody(dateRange, pageUrl, cfg.rsid(),
                        cfg.campaign_pdf_segment_id(), cfg.pdf_page_evar(), cfg.pdf_asset_evar());
                JsonNode pdfResp = postJson(reportsUrl, pdfBody, token, apiKey, companyId);
                JsonNode rows = pdfResp.path("rows");
                if (rows.isArray()) {
                    rows.forEach(pdfData::add);
                }
            } catch (Exception ex) {
                log.warn("PDF download report failed: {}", ex.toString());
            }
        }

        // Build final response (now includes Node.js fields)
        ObjectNode resp = mapper.createObjectNode();
        ObjectNode metrics = mapper.createObjectNode();

        acc.baseMetrics.fields().forEachRemaining(e -> metrics.set(e.getKey(), e.getValue()));

        metrics.put("bounceRate", acc.bounceRate);
        metrics.put("conversionRate", acc.conversionRate);
        metrics.put("avgTimePerVisitSeconds", acc.avgTimePerVisitSeconds);

        metrics.put("event9", acc.event9);
        metrics.put("mobileVisits", acc.mobileVisits);
        metrics.put("nonMobileVisits", acc.nonMobileVisits);
        metrics.put("mobileVisitPct", acc.mobileVisitPct);
        metrics.put("nonMobileVisitPct", acc.nonMobileVisitPct);

        metrics.put("event8", acc.event8);
        metrics.put("formStartCount", acc.formStartCount);

        // NEW metrics (Node.js parity)
        metrics.put("event132", acc.event132);
        metrics.put("faqClicked", acc.faqClicked);
        metrics.put("campaignFaqClicked", acc.campaignFaqClicked);
        metrics.put("downloadClick", acc.downloadClick);
        metrics.put("videoPlayed", acc.videoPlayed);

        metrics.put("peakTrafficHourLabel", acc.peakTrafficHourLabel);
        metrics.set("pdfData", pdfData);

        resp.set("pageAnalyticsMetrics", metrics);
        return resp;
    }

    @Override
    public ObjectNode fetchSiteInsightsMetrics(String start, String end) throws Exception {
        requireNonBlank(cfg.api_key(), "api_key");
        requireNonBlank(cfg.client_id(), "client_id");
        requireNonBlank(cfg.client_secret(), "client_secret");
        requireNonBlank(cfg.company_id(), "company_id");
        requireNonBlank(cfg.rsid(), "rsid");

        final String dateRange = buildDateRange(
                nullTo(cfg.default_start_date(), start),
                nullTo(cfg.default_end_date(), end));
        final String token = getAccessToken();

        ObjectNode resp = mapper.createObjectNode();
        resp.set("siteAnalyticsMetrics", fetchSiteMetrics(dateRange, token));
        return resp;
    }

    @Override
    public ObjectNode fetchTrafficInsightsMetrics(String start, String end) throws Exception {
        requireNonBlank(cfg.api_key(), "api_key");
        requireNonBlank(cfg.client_id(), "client_id");
        requireNonBlank(cfg.client_secret(), "client_secret");
        requireNonBlank(cfg.company_id(), "company_id");
        requireNonBlank(cfg.rsid(), "rsid");

        final String dateRange = buildDateRange(
                nullTo(cfg.default_start_date(), start),
                nullTo(cfg.default_end_date(), end));
        final String token = getAccessToken();

        Map<String, String> errors = new ConcurrentHashMap<>();
        CompletableFuture<ArrayNode> channelF = runSection("trafficByChannel", errors,
                () -> fetchTrafficByChannel(dateRange, token), mapper.createArrayNode());
        CompletableFuture<ArrayNode> pagesF = runSection("topLandingPages", errors,
                () -> fetchTopLandingPages(dateRange, token), mapper.createArrayNode());
        CompletableFuture<ArrayNode> citiesF = runSection("topCitiesByUsers", errors,
                () -> fetchTopCities(dateRange, token), mapper.createArrayNode());
        CompletableFuture<ObjectNode> siteF = runSection("siteAnalyticsMetrics", errors,
                () -> fetchSiteMetrics(dateRange, token), mapper.createObjectNode());

        ObjectNode insights = mapper.createObjectNode();
        insights.set("trafficByChannel", channelF.join());
        insights.set("topLandingPages", pagesF.join());
        insights.set("topCitiesByUsers", citiesF.join());
        insights.set("siteAnalyticsMetrics", siteF.join());

        ObjectNode errorNode = mapper.createObjectNode();
        errors.forEach(errorNode::put);
        insights.set("errors", errorNode);

        ObjectNode resp = mapper.createObjectNode();
        resp.set("trafficInsights", insights);
        return resp;
    }

    @Override
    public ObjectNode fetchSearchInsightsMetrics(String start, String end) throws Exception {
        requireNonBlank(cfg.api_key(), "api_key");
        requireNonBlank(cfg.client_id(), "client_id");
        requireNonBlank(cfg.client_secret(), "client_secret");
        requireNonBlank(cfg.company_id(), "company_id");
        requireNonBlank(cfg.rsid(), "rsid");

        final String effectiveStart = nullTo(cfg.default_start_date(), start);
        final String effectiveEnd = nullTo(cfg.default_end_date(), end);
        final String dateRange = buildDateRange(effectiveStart, effectiveEnd);
        final String token = getAccessToken();

        Map<String, String> errors = new ConcurrentHashMap<>();
        CompletableFuture<ObjectNode> metricsF = runSection("searchAnalyticsMetrics", errors,
                () -> fetchSearchAnalyticsMetrics(dateRange, token), mapper.createObjectNode());
        CompletableFuture<ArrayNode> keywordsF = runSection("topSearchKeywords", errors,
                () -> fetchTopSearchKeywords(dateRange, token), mapper.createArrayNode());
        CompletableFuture<ArrayNode> clicksF = runSection("topClicks", errors,
                () -> fetchTopClicks(dateRange, token), mapper.createArrayNode());
        ObjectNode insights = mapper.createObjectNode();
        insights.set("searchAnalyticsMetrics", metricsF.join());
        insights.set("topSearchKeywords", keywordsF.join());
        insights.set("topClicks", clicksF.join());

        ObjectNode errorNode = mapper.createObjectNode();
        errors.forEach(errorNode::put);
        insights.set("errors", errorNode);

        ObjectNode resp = mapper.createObjectNode();
        resp.set("searchInsights", insights);
        return resp;
    }

    @Override
    public ObjectNode fetchSearchesOverTimeMetrics(String start) throws Exception {
        requireNonBlank(cfg.api_key(), "api_key");
        requireNonBlank(cfg.client_id(), "client_id");
        requireNonBlank(cfg.client_secret(), "client_secret");
        requireNonBlank(cfg.company_id(), "company_id");
        requireNonBlank(cfg.rsid(), "rsid");

        final String effectiveStart = nullTo(cfg.default_start_date(), start);
        if (effectiveStart == null || effectiveStart.isBlank()) {
            throw new IllegalArgumentException("start is required");
        }
        final LocalDate from;
        try {
            from = LocalDate.parse(effectiveStart);
        } catch (Exception e) {
            throw new IllegalArgumentException("start must be yyyy-MM-dd");
        }
        // 3 complete calendar months immediately before the selected "from" month
        final LocalDate rangeStart = from.withDayOfMonth(1).minusMonths(3);
        final LocalDate rangeEnd = from.withDayOfMonth(1).minusDays(1);
        final String dateRange = buildDateRange(rangeStart.toString(), rangeEnd.toString());
        final String token = getAccessToken();

        Map<String, String> errors = new ConcurrentHashMap<>();
        CompletableFuture<ArrayNode> overTimeF = runSection("searchesOverTime", errors,
                () -> fetchSearchesOverTime(dateRange, token), mapper.createArrayNode());

        ObjectNode result = mapper.createObjectNode();
        result.set("searchesOverTime", overTimeF.join());
        ObjectNode errorNode = mapper.createObjectNode();
        errors.forEach(errorNode::put);
        result.set("errors", errorNode);

        ObjectNode resp = mapper.createObjectNode();
        resp.set("searchesOverTimeInsights", result);
        return resp;
    }

    /**
     * Same site metrics as {@link #fetchSiteMetrics}, but with the search-related
     * metric ids renamed to friendly labels and two derived rates added:
     * Search Completion Rate = Total Searches / Search Start * 100
     * No Search Result = event315 / Total Searches * 100
     */
    private ObjectNode fetchSearchAnalyticsMetrics(String dateRange, String token) throws Exception {
        ObjectNode siteMetrics = fetchSiteMetrics(dateRange, token);

        ObjectNode searchMetrics = mapper.createObjectNode();
        siteMetrics.fields().forEachRemaining(e -> {
            String key = e.getKey();
            if ("event330".equals(key)) {
                key = "Search Start";
            } else if ("cm200000889_6ab11e4986149c7c23a0bf29".equals(key)) {
                key = "Total Searches";
            }
            searchMetrics.set(key, e.getValue());
        });

        double searchStart = number(siteMetrics.path("event330"));
        double totalSearches = number(siteMetrics.path("cm200000889_6ab11e4986149c7c23a0bf29"));
        double noResult = number(siteMetrics.path("event315"));
        searchMetrics.put("Search Completion Rate", round2(searchStart > 0 ? (totalSearches / searchStart) * 100 : 0));
        searchMetrics.put("No Search Result", round2(totalSearches > 0 ? (noResult / totalSearches) * 100 : 0));
        return searchMetrics;
    }

    private ArrayNode fetchTopSearchKeywords(String dateRange, String token) throws Exception {
        // over-fetch so the "Unspecified" row can be dropped while still returning 5 results
        ObjectNode body = buildDimensionRequestBody(dateRange, "variables/evar11", 10,
                "metrics/event308", "metrics/event309", "cm200000889_6a795f116bf1f84ccb43cdae");
        JsonNode data = postJson(cfg.reports_endpoint(), body, token, cfg.api_key(), cfg.company_id());

        ArrayNode out = mapper.createArrayNode();
        ArrayNode rows = asArray(data.path("rows"));
        if (rows == null) return out;
        for (JsonNode row : rows) {
            if (out.size() >= 5) break;
            String term = text(row, "value");
            if (term == null || "unspecified".equalsIgnoreCase(term)) continue;
            ArrayNode d = asArray(row.path("data"));
            double searchCount = number(getIdx(d, 0)) + number(getIdx(d, 1));
            ObjectNode item = mapper.createObjectNode();
            item.put("searchTerm", term);
            item.put("searchCount", Math.round(searchCount));
            out.add(item);
        }
        return out;
    }

    private ArrayNode fetchTopClicks(String dateRange, String token) throws Exception {
        // over-fetch so the "Unspecified" row can be dropped while still returning 5 results
        ObjectNode body = buildDimensionRequestBody(dateRange, "variables/evar11", 10, "metrics/event308");
        JsonNode data = postJson(cfg.reports_endpoint(), body, token, cfg.api_key(), cfg.company_id());

        ArrayNode out = mapper.createArrayNode();
        ArrayNode rows = asArray(data.path("rows"));
        if (rows == null) return out;
        for (JsonNode row : rows) {
            if (out.size() >= 5) break;
            String term = text(row, "value");
            if (term == null || "unspecified".equalsIgnoreCase(term)) continue;
            double clicks = number(getIdx(asArray(row.path("data")), 0));
            ObjectNode item = mapper.createObjectNode();
            item.put("term", term);
            item.put("clicks", Math.round(clicks));
            out.add(item);
        }
        return out;
    }

    private ArrayNode fetchSearchesOverTime(String dateRange, String token) throws Exception {
        ObjectNode body = buildDimensionRequestBody(dateRange, "variables/daterangemonth",
                "metrics/event308", "metrics/event309", "cm200000889_6ab11e4986149c7c23a0bf29");
        JsonNode data = postJson(cfg.reports_endpoint(), body, token, cfg.api_key(), cfg.company_id());

        ArrayNode out = mapper.createArrayNode();
        ArrayNode rows = asArray(data.path("rows"));
        if (rows == null) return out;
        List<Map.Entry<YearMonth, ObjectNode>> items = new ArrayList<>();
        for (JsonNode row : rows) {
            String rawMonth = text(row, "value");
            if (rawMonth == null) continue;
            YearMonth ym;
            try {
                ym = YearMonth.parse(rawMonth, DateTimeFormatter.ofPattern("MMM yyyy", Locale.ENGLISH));
            } catch (Exception e) {
                continue;
            }
            double searchCount = number(getIdx(asArray(row.path("data")), 2));
            ObjectNode item = mapper.createObjectNode();
            item.put("month", expandMonth(rawMonth));
            item.put("searchCount", Math.round(searchCount));
            items.add(new java.util.AbstractMap.SimpleEntry<>(ym, item));
        }
        // Adobe orders rows by metric value; the chart needs calendar order
        items.sort(Map.Entry.comparingByKey());
        items.forEach(e -> out.add(e.getValue()));
        return out;
    }

    @Override
    public ObjectNode fetchBlogsPerformanceMetrics(String start, String end) throws Exception {
        requireNonBlank(cfg.api_key(), "api_key");
        requireNonBlank(cfg.client_id(), "client_id");
        requireNonBlank(cfg.client_secret(), "client_secret");
        requireNonBlank(cfg.company_id(), "company_id");
        requireNonBlank(cfg.rsid(), "rsid");

        final String dateRange = buildDateRange(
                nullTo(cfg.default_start_date(), start),
                nullTo(cfg.default_end_date(), end));
        final String token = getAccessToken();

        Map<String, String> errors = new ConcurrentHashMap<>();
        CompletableFuture<ArrayNode> blogsF = runSection("topBlogs", errors,
                () -> fetchTopBlogs(dateRange, token), mapper.createArrayNode());
        CompletableFuture<ArrayNode> categoriesF = runSection("topBlogCategories", errors,
                () -> fetchTopBlogCategories(dateRange, token), mapper.createArrayNode());

        ObjectNode performance = mapper.createObjectNode();
        performance.set("topBlogs", blogsF.join());
        performance.set("topBlogCategories", categoriesF.join());

        ObjectNode errorNode = mapper.createObjectNode();
        errors.forEach(errorNode::put);
        performance.set("errors", errorNode);

        ObjectNode resp = mapper.createObjectNode();
        resp.set("blogsPerformance", performance);
        return resp;
    }

    @Override
    public ObjectNode fetchChannelCampaignGeoMetrics(String start, String end) throws Exception {
        requireNonBlank(cfg.api_key(), "api_key");
        requireNonBlank(cfg.client_id(), "client_id");
        requireNonBlank(cfg.client_secret(), "client_secret");
        requireNonBlank(cfg.company_id(), "company_id");
        requireNonBlank(cfg.rsid(), "rsid");

        final String dateRange = buildDateRange(
                nullTo(cfg.default_start_date(), start),
                nullTo(cfg.default_end_date(), end));
        final String token = getAccessToken();

        Map<String, String> errors = new ConcurrentHashMap<>();
        CompletableFuture<ArrayNode> channelsF = runSection("channelPerformance", errors,
                () -> fetchVisitsBounceLeadsRows(dateRange, token, "variables/marketingchannel", "channel"),
                mapper.createArrayNode());
        CompletableFuture<ArrayNode> campaignsF = runSection("topCampaigns", errors,
                () -> fetchVisitsBounceLeadsRows(dateRange, token, "variables/evar87", "campaign"),
                mapper.createArrayNode());
        CompletableFuture<ObjectNode> aiF = runSection("aiTrafficData", errors,
                () -> fetchAiTrafficData(dateRange, token), mapper.createObjectNode());

        ObjectNode result = mapper.createObjectNode();
        result.set("channelPerformance", channelsF.join());
        result.set("topCampaigns", campaignsF.join());
        result.set("aiTrafficData", aiF.join());

        ObjectNode errorNode = mapper.createObjectNode();
        errors.forEach(errorNode::put);
        result.set("errors", errorNode);

        ObjectNode resp = mapper.createObjectNode();
        resp.set("channelCampaignGeo", result);
        return resp;
    }

    /**
     * visits = metrics/visits, bounce = bounces / visits * 100,
     * leads = metrics/event9, conversionRate = event9 / visits * 100
     */
    private ArrayNode fetchVisitsBounceLeadsRows(String dateRange, String token, String dimension,
                                                 String labelField) throws Exception {
        ObjectNode body = buildDimensionRequestBody(dateRange, dimension, 11,
                "metrics/visits", "metrics/bounces", "metrics/event9");
        JsonNode data = postJson(cfg.reports_endpoint(), body, token, cfg.api_key(), cfg.company_id());

        ArrayNode out = mapper.createArrayNode();
        ArrayNode rows = asArray(data.path("rows"));
        if (rows == null) return out;
        for (JsonNode row : rows) {
            if (out.size() >= 10) break;
            String name = text(row, "value");
            if (name == null || "unspecified".equalsIgnoreCase(name)) continue;
            ArrayNode d = asArray(row.path("data"));
            double visits = number(getIdx(d, 0));
            double bounces = number(getIdx(d, 1));
            double leads = number(getIdx(d, 2));
            ObjectNode item = mapper.createObjectNode();
            item.put(labelField, "channel".equals(labelField) && "Natural Search".equalsIgnoreCase(name)
                    ? "Organic Search" : name);
            item.put("visits", Math.round(visits));
            item.put("bounce", round2(visits > 0 ? (bounces / visits) * 100 : 0));
            item.put("leads", Math.round(leads));
            item.put("conversionRate", round2(visits > 0 ? (leads / visits) * 100 : 0));
            out.add(item);
        }
        return out;
    }

    private ObjectNode fetchAiTrafficData(String dateRange, String token) throws Exception {
        ObjectNode aiBody = buildSegmentDimensionRequestBody(dateRange, "variables/referrer", 6, "AI_Traffic",
                "s200000889_68d2680bdce3f91fc731fc7d", "AI Traffic", "AI Traffic Leads");
        // totals are independent of the dimension/limit, so a 1-row report is enough
        ObjectNode totalBody = buildDimensionRequestBody(dateRange, "variables/marketingchannel", 1, "metrics/visits");

        CompletableFuture<JsonNode> aiF = CompletableFuture.supplyAsync(() -> {
            try {
                return postJson(cfg.reports_endpoint(), aiBody, token, cfg.api_key(), cfg.company_id());
            } catch (Exception e) {
                throw new java.util.concurrent.CompletionException(e);
            }
        }, executor);
        JsonNode totalData = postJson(cfg.reports_endpoint(), totalBody, token, cfg.api_key(), cfg.company_id());
        JsonNode aiData;
        try {
            aiData = aiF.join();
        } catch (java.util.concurrent.CompletionException e) {
            throw (e.getCause() instanceof Exception) ? (Exception) e.getCause() : e;
        }

        double totalAiVisits = number(getIdx(asArray(aiData.at("/summaryData/totals")), 0));
        double totalVisits = number(getIdx(asArray(totalData.at("/summaryData/totals")), 0));

        ArrayNode sources = mapper.createArrayNode();
        ArrayNode rows = asArray(aiData.path("rows"));
        if (rows != null) {
            for (JsonNode row : rows) {
                if (sources.size() >= 5) break;
                String source = text(row, "value");
                if (source == null || "unspecified".equalsIgnoreCase(source)) continue;
                ObjectNode item = mapper.createObjectNode();
                item.put("source", source);
                item.put("visits", Math.round(number(getIdx(asArray(row.path("data")), 0))));
                sources.add(item);
            }
        }

        ObjectNode out = mapper.createObjectNode();
        out.put("totalAiVisits", Math.round(totalAiVisits));
        out.put("totalVisits", Math.round(totalVisits));
        out.put("percentOfTotalVisits", round2(totalVisits > 0 ? (totalAiVisits / totalVisits) * 100 : 0));
        out.set("sources", sources);
        return out;
    }

    @Override
    public ObjectNode fetchCalculatorsToolsMetrics(String start, String end) throws Exception {
        requireNonBlank(cfg.api_key(), "api_key");
        requireNonBlank(cfg.client_id(), "client_id");
        requireNonBlank(cfg.client_secret(), "client_secret");
        requireNonBlank(cfg.company_id(), "company_id");
        requireNonBlank(cfg.rsid(), "rsid");

        final String effectiveEnd = nullTo(cfg.default_end_date(), end);
        final String dateRange = buildDateRange(nullTo(cfg.default_start_date(), start), effectiveEnd);
        final String token = getAccessToken();

        Map<String, String> errors = new ConcurrentHashMap<>();
        CompletableFuture<ArrayNode> formsF = runSection("topPerformingForms", errors,
                () -> fetchFormSubmissionsBy(dateRange, token, "variables/evar17", "formName"),
                mapper.createArrayNode());
        CompletableFuture<ArrayNode> pagesF = runSection("topPagesWithFormSubmission", errors,
                () -> fetchTopPages(dateRange, token, false), mapper.createArrayNode());
        CompletableFuture<ArrayNode> topPagesF = runSection("topPages", errors,
                () -> fetchTopPages(dateRange, token, true), mapper.createArrayNode());
        CompletableFuture<ArrayNode> toolsF = runSection("toolPerformance", errors,
                () -> fetchToolPerformance(dateRange, token), mapper.createArrayNode());
        CompletableFuture<ArrayNode> organicF = runSection("organicConversions", errors,
                () -> fetchOrganicConversions(effectiveEnd, token), mapper.createArrayNode());
        CompletableFuture<ArrayNode> miniFormsF = runSection("formSubmissionsOnMiniForm", errors,
                () -> fetchMiniFormSubmissions(dateRange, token), mapper.createArrayNode());

        ObjectNode result = mapper.createObjectNode();
        result.set("topPerformingForms", formsF.join());
        result.set("topPagesWithFormSubmission", pagesF.join());
        result.set("topPages", topPagesF.join());
        result.set("toolPerformance", toolsF.join());
        result.set("organicConversions", organicF.join());
        result.set("formSubmissionsOnMiniForm", miniFormsF.join());

        ObjectNode errorNode = mapper.createObjectNode();
        errors.forEach(errorNode::put);
        result.set("errors", errorNode);

        ObjectNode resp = mapper.createObjectNode();
        resp.set("calculatorsTools", result);
        return resp;
    }

    /**
     * YTD Performance. The month before the "end" date's month is the last complete month (the
     * current month may not have complete data), so with end = 2026-12-21:
     * currentYear = 2026-01-01 to 2026-11-30 and lastYear = 2025-01-01 to 2025-11-30.
     * Both periods are fetched at the same time. Response:
     * { "ytdPerformance": { "currentYear": { startDate, endDate, visits, monthlyUniqueVisitors, formSubmits,
     *   conversionRate }, "lastYear": { ... }, "change": { visits, monthlyUniqueVisitors, formSubmits,
     *   conversionRate }, "errors": { ... } } }
     * change is in percent (1 decimal), for conversionRate too: the rate's own change, (current - last) / last,
     * of the rounded rates as the card shows them (2.79% against 3.07% is -9.1).
     * A period that failed has null values (and null changes), with its message in errors.
     * How a period is fetched, and what monthlyUniqueVisitors counts: see fetchYtdPeriod.
     */
    @Override
    public ObjectNode fetchYtdPerformanceMetrics(String end) throws Exception {
        requireNonBlank(cfg.api_key(), "api_key");
        requireNonBlank(cfg.client_id(), "client_id");
        requireNonBlank(cfg.client_secret(), "client_secret");
        requireNonBlank(cfg.company_id(), "company_id");
        requireNonBlank(cfg.rsid(), "rsid");

        final String effectiveEnd = nullTo(cfg.default_end_date(), end);
        if (effectiveEnd == null || effectiveEnd.isBlank()) {
            throw new IllegalArgumentException("end is required");
        }
        final LocalDate to;
        try {
            to = LocalDate.parse(effectiveEnd);
        } catch (Exception e) {
            throw new IllegalArgumentException("end must be yyyy-MM-dd");
        }
        final YearMonth lastCompleteMonth = YearMonth.from(to).minusMonths(1);
        final LocalDate currentStart = lastCompleteMonth.atDay(1).withDayOfYear(1);
        final LocalDate currentEnd = lastCompleteMonth.atEndOfMonth();
        final LocalDate lastStart = currentStart.minusYears(1);
        final LocalDate lastEnd = lastCompleteMonth.minusYears(1).atEndOfMonth();
        final String token = getAccessToken();

        Map<String, String> errors = new ConcurrentHashMap<>();
        CompletableFuture<ObjectNode> currentF = runSection("currentYear", errors,
                () -> fetchYtdPeriod(currentStart, currentEnd, token),
                ytdPeriod(currentStart, currentEnd));
        CompletableFuture<ObjectNode> lastF = runSection("lastYear", errors,
                () -> fetchYtdPeriod(lastStart, lastEnd, token),
                ytdPeriod(lastStart, lastEnd));
        ObjectNode current = currentF.join();
        ObjectNode last = lastF.join();

        ObjectNode change = mapper.createObjectNode();
        for (String key : new String[] { "visits", "monthlyUniqueVisitors", "formSubmits", "conversionRate" }) {
            change.put(key, percentChange(current.get(key), last.get(key)));
        }

        ObjectNode result = mapper.createObjectNode();
        result.set("currentYear", current);
        result.set("lastYear", last);
        result.set("change", change);
        ObjectNode errorNode = mapper.createObjectNode();
        errors.forEach(errorNode::put);
        result.set("errors", errorNode);

        ObjectNode resp = mapper.createObjectNode();
        resp.set("ytdPerformance", result);
        return resp;
    }

    /**
     * Monthly Performance: the month of the "start" date and the two months before it, each a complete
     * calendar month (start = 2026-11-23 -> Sep, Oct and Nov 2026). Same metrics as the KPI tiles, without
     * segments: visits = metrics/visits, uniqueVisitors = metrics/visitors (that month's own unique
     * visitors), formSubmits = metrics/event9. Newest month first:
     * { "monthlyPerformance": { "months": [ { "month": "2026-11", "label": "Nov 2026", "visits": 1264772,
     *   "uniqueVisitors": 894669, "formSubmits": 32335 }, ... ] } }; a month without data has 0.
     */
    @Override
    public ObjectNode fetchMonthlyPerformanceMetrics(String start) throws Exception {
        requireNonBlank(cfg.api_key(), "api_key");
        requireNonBlank(cfg.client_id(), "client_id");
        requireNonBlank(cfg.client_secret(), "client_secret");
        requireNonBlank(cfg.company_id(), "company_id");
        requireNonBlank(cfg.rsid(), "rsid");

        final YearMonth newest;
        try {
            newest = YearMonth.from(LocalDate.parse(nullTo(cfg.default_start_date(), start)));
        } catch (Exception e) {
            throw new IllegalArgumentException("start must be yyyy-MM-dd");
        }
        final YearMonth oldest = newest.minusMonths(MONTHLY_MONTHS - 1);

        ObjectNode body = buildDimensionRequestBody(
                buildDateRange(oldest.atDay(1).toString(), newest.atEndOfMonth().toString()),
                "variables/daterangemonth", MONTHLY_MONTHS, "metrics/visits", "metrics/visitors", "metrics/event9");
        JsonNode data = postJsonWithRetry(cfg.reports_endpoint(), body, getAccessToken(), cfg.api_key(),
                cfg.company_id());

        // Adobe orders rows by metric value, so each row is matched to its month by its label ("Oct 2026")
        DateTimeFormatter monthLabel = DateTimeFormatter.ofPattern("MMM yyyy", Locale.ENGLISH);
        Map<YearMonth, ArrayNode> byMonth = new HashMap<>();
        ArrayNode rows = asArray(data.path("rows"));
        if (rows != null) {
            for (JsonNode row : rows) {
                String rawMonth = text(row, "value");
                if (rawMonth == null) continue;
                try {
                    byMonth.put(YearMonth.parse(rawMonth, monthLabel), asArray(row.path("data")));
                } catch (Exception e) {
                    log.debug("Monthly performance: skipped row {}", rawMonth);
                }
            }
        }

        ArrayNode months = mapper.createArrayNode();
        for (YearMonth month = newest; !month.isBefore(oldest); month = month.minusMonths(1)) {
            ArrayNode values = byMonth.get(month);
            ObjectNode item = mapper.createObjectNode();
            item.put("month", month.toString());
            item.put("label", month.format(monthLabel));
            item.put("visits", Math.round(number(getIdx(values, 0))));
            item.put("uniqueVisitors", Math.round(number(getIdx(values, 1))));
            item.put("formSubmits", Math.round(number(getIdx(values, 2))));
            months.add(item);
        }

        ObjectNode result = mapper.createObjectNode();
        result.set("months", months);
        ObjectNode resp = mapper.createObjectNode();
        resp.set("monthlyPerformance", result);
        return resp;
    }

    /** A YTD period with its dates and no values yet (what a failed period returns). */
    private ObjectNode ytdPeriod(LocalDate start, LocalDate end) {
        ObjectNode period = mapper.createObjectNode();
        period.put("startDate", start.toString());
        period.put("endDate", end.toString());
        for (String key : new String[] { "visits", "monthlyUniqueVisitors", "formSubmits", "conversionRate" }) {
            period.putNull(key);
        }
        return period;
    }

    /**
     * One YTD period, within YTD_SEGMENT_IDS: form submits (metrics/event9), visits, monthly unique visitors
     * and conversionRate = form submits / visits * 100.
     *
     * Adobe refuses a report over 11 months with both segments (HTTP 422 oberon_resp_err_unhashes_exceeded,
     * "max network bytes per report exceeded") but answers one over 3 months, so the period is fetched in
     * parts of up to YTD_PART_MONTHS, broken down by month. Visits and form submits are the parts' totals
     * added up, which is exact. Unique visitors are counted per month and added up (monthlyUniqueVisitors):
     * someone who visits in March and in July counts twice, so this is more than the period's true unique
     * visitors, which Adobe will not count for the whole year. It is done the same way for every period, so
     * the two years compare fairly.
     * A period is kept for YTD_CACHE_MS: past months hardly change, and the card reloads on every date change.
     */
    private ObjectNode fetchYtdPeriod(LocalDate start, LocalDate end, String token) throws Exception {
        final String cacheKey = start + "/" + end;
        CachedYtd cached = ytdCache.get(cacheKey);
        if (cached != null && cached.expiresAtMs > System.currentTimeMillis()) {
            return cached.period.deepCopy();
        }

        List<CompletableFuture<double[]>> parts = new ArrayList<>();
        for (LocalDate from = start; !from.isAfter(end); from = from.plusMonths(YTD_PART_MONTHS)) {
            final LocalDate partStart = from;
            final LocalDate partEnd = from.plusMonths(YTD_PART_MONTHS).minusDays(1).isAfter(end)
                    ? end : from.plusMonths(YTD_PART_MONTHS).minusDays(1);
            parts.add(ytdAsync(() -> fetchYtdPart(partStart, partEnd, token)));
        }
        double formSubmits = 0;
        double visits = 0;
        double monthlyVisitors = 0;
        for (CompletableFuture<double[]> part : parts) {
            double[] t = await(part);
            formSubmits += t[0];
            visits += t[1];
            monthlyVisitors += t[2];
        }

        ObjectNode period = ytdPeriod(start, end);
        period.put("visits", Math.round(visits));
        period.put("monthlyUniqueVisitors", Math.round(monthlyVisitors));
        period.put("formSubmits", Math.round(formSubmits));
        period.put("conversionRate", round2(visits > 0 ? (formSubmits / visits) * 100 : 0));
        ytdCache.put(cacheKey, new CachedYtd(period.deepCopy(), System.currentTimeMillis() + YTD_CACHE_MS));
        return period;
    }

    /**
     * One part of a YTD period (at most YTD_PART_MONTHS, starting on the 1st), by month (variables/daterangemonth):
     * { form submits, visits } of the whole part, then its months' unique visitors added up.
     */
    private double[] fetchYtdPart(LocalDate start, LocalDate end, String token) throws Exception {
        ObjectNode body = buildDimensionRequestBody(buildDateRange(start.toString(), end.toString()),
                "variables/daterangemonth", YTD_PART_MONTHS, "metrics/event9", "metrics/visits", "metrics/visitors");
        ArrayNode globalFilters = (ArrayNode) body.get("globalFilters");
        for (String segmentId : YTD_SEGMENT_IDS) {
            ObjectNode segment = obj("type", "segment");
            segment.put("segmentId", segmentId);
            globalFilters.add(segment);
        }

        // Retried on a temporary error: these reports run in the burst of reports after a date change
        JsonNode data = postJsonWithRetry(cfg.reports_endpoint(), body, token, cfg.api_key(), cfg.company_id(),
                YTD_SOCKET_TIMEOUT_MS);

        ArrayNode filtered = asArray(data.at("/summaryData/filteredTotals"));
        ArrayNode totals = asArray(data.at("/summaryData/totals"));
        ArrayNode source = (filtered != null && filtered.size() > 0) ? filtered : totals;
        if (source == null || source.size() < 3) {
            throw new IOException("Reports API returned no totals: " + data.path("summaryData"));
        }
        double monthlyVisitors = 0;
        ArrayNode rows = asArray(data.path("rows"));
        if (rows != null) {
            for (JsonNode row : rows) {
                monthlyVisitors += number(getIdx(asArray(row.path("data")), 2));
            }
        }
        return new double[] { number(source.get(0)), number(source.get(1)), monthlyVisitors };
    }

    /** Runs a YTD part on its own pool: the period task waiting for it holds a thread of the main pool. */
    private <T> CompletableFuture<T> ytdAsync(Callable<T> task) {
        return CompletableFuture.supplyAsync(() -> {
            try {
                return task.call();
            } catch (Exception e) {
                throw new CompletionException(e);
            }
        }, ytdExecutor);
    }

    /** join() that throws the task's own exception, so its message reaches errors unchanged. */
    private static <T> T await(CompletableFuture<T> future) throws Exception {
        try {
            return future.join();
        } catch (CompletionException e) {
            if (e.getCause() instanceof Exception) throw (Exception) e.getCause();
            throw e;
        }
    }

    /** A YTD period and until when it may be served from the cache. */
    private static final class CachedYtd {
        final ObjectNode period;
        final long expiresAtMs;

        CachedYtd(ObjectNode period, long expiresAtMs) {
            this.period = period;
            this.expiresAtMs = expiresAtMs;
        }
    }

    /** Change from last to current in percent, 1 decimal; null without both values or when last is 0. */
    private static Double percentChange(JsonNode current, JsonNode last) {
        if (current == null || last == null || !current.isNumber() || !last.isNumber() || last.asDouble() == 0) {
            return null;
        }
        return Math.round((current.asDouble() - last.asDouble()) / last.asDouble() * 1000d) / 10d;
    }

    // Top 10 rows of metrics/event9 (form submissions) for the given dimension, skipping "Unspecified".
    private ArrayNode fetchFormSubmissionsBy(String dateRange, String token, String dimension,
                                             String labelField) throws Exception {
        ObjectNode body = buildDimensionRequestBody(dateRange, dimension, 11, "metrics/event9");
        JsonNode data = postJson(cfg.reports_endpoint(), body, token, cfg.api_key(), cfg.company_id());

        ArrayNode out = mapper.createArrayNode();
        ArrayNode rows = asArray(data.path("rows"));
        if (rows == null) return out;
        for (JsonNode row : rows) {
            if (out.size() >= 10) break;
            String name = text(row, "value");
            if (name == null || "unspecified".equalsIgnoreCase(name)) continue;
            ObjectNode item = mapper.createObjectNode();
            item.put(labelField, name);
            item.put("formSubmissions", Math.round(number(getIdx(asArray(row.path("data")), 0))));
            out.add(item);
        }
        return out;
    }

    /**
     * Total conversions - Organic: form submissions (metrics/event9) in ORGANIC_SEGMENT_IDS for the
     * month of the "to" date and the two months before it, each a complete calendar month
     * (e.g. to = 2026-12-21 -> Oct, Nov and Dec 2026, 2026-10-01 to 2026-12-31).
     * Newest month first: [{ "month": "Dec 2026", "formSubmissions": 19735 }, ...];
     * a month without data has 0.
     */
    private ArrayNode fetchOrganicConversions(String end, String token) throws Exception {
        final YearMonth last;
        try {
            last = YearMonth.from(LocalDate.parse(end));
        } catch (Exception e) {
            throw new IllegalArgumentException("end must be yyyy-MM-dd");
        }
        final YearMonth first = last.minusMonths(2);

        ObjectNode body = buildDimensionRequestBody(
                buildDateRange(first.atDay(1).toString(), last.atEndOfMonth().toString()),
                "variables/daterangemonth", 3, "metrics/event9");
        ArrayNode globalFilters = (ArrayNode) body.get("globalFilters");
        for (String segmentId : ORGANIC_SEGMENT_IDS) {
            ObjectNode segment = obj("type", "segment");
            segment.put("segmentId", segmentId);
            globalFilters.add(segment);
        }
        // Retried on a temporary error: this report runs late in the burst of reports after a date change
        JsonNode data = postJsonWithRetry(cfg.reports_endpoint(), body, token, cfg.api_key(), cfg.company_id());

        // Adobe orders rows by metric value, so each row is matched to its month by its label ("Oct 2026")
        DateTimeFormatter monthLabel = DateTimeFormatter.ofPattern("MMM yyyy", Locale.ENGLISH);
        Map<YearMonth, Double> byMonth = new HashMap<>();
        ArrayNode rows = asArray(data.path("rows"));
        if (rows != null) {
            for (JsonNode row : rows) {
                String rawMonth = text(row, "value");
                if (rawMonth == null) continue;
                try {
                    byMonth.put(YearMonth.parse(rawMonth, monthLabel), number(getIdx(asArray(row.path("data")), 0)));
                } catch (Exception e) {
                    log.debug("Organic conversions: skipped row {}", rawMonth);
                }
            }
        }

        ArrayNode out = mapper.createArrayNode();
        for (YearMonth month = last; !month.isBefore(first); month = month.minusMonths(1)) {
            ObjectNode item = mapper.createObjectNode();
            item.put("month", month.format(monthLabel));
            item.put("formSubmissions", Math.round(byMonth.getOrDefault(month, 0d)));
            out.add(item);
        }
        return out;
    }

    /**
     * Top 10 pages (variables/evar54), skipping "Unspecified": visits = metrics/visits,
     * formSubmissions = metrics/event9, conversionRate = formSubmissions / visits * 100.
     * byVisits true: most visited first ("Top 10 Pages" on Executive Summary).
     * byVisits false: most form submissions first ("Top 10 Pages with Form Submission").
     * Adobe sorts the rows by the first metric, so the sort metric is requested first.
     */
    private ArrayNode fetchTopPages(String dateRange, String token, boolean byVisits) throws Exception {
        ObjectNode body = byVisits
                ? buildDimensionRequestBody(dateRange, "variables/evar54", 11, "metrics/visits", "metrics/event9")
                : buildDimensionRequestBody(dateRange, "variables/evar54", 11, "metrics/event9", "metrics/visits");
        int visitsColumn = byVisits ? 0 : 1;
        int formsColumn = byVisits ? 1 : 0;
        JsonNode data = postJson(cfg.reports_endpoint(), body, token, cfg.api_key(), cfg.company_id());

        ArrayNode out = mapper.createArrayNode();
        ArrayNode rows = asArray(data.path("rows"));
        if (rows == null) return out;
        for (JsonNode row : rows) {
            if (out.size() >= 10) break;
            String page = text(row, "value");
            if (page == null || "unspecified".equalsIgnoreCase(page)) continue;
            ArrayNode d = asArray(row.path("data"));
            double visits = number(getIdx(d, visitsColumn));
            double formSubmissions = number(getIdx(d, formsColumn));
            ObjectNode item = mapper.createObjectNode();
            item.put("pageName", page);
            item.put("visits", Math.round(visits));
            item.put("formSubmissions", Math.round(formSubmissions));
            item.put("conversionRate", round2(visits > 0 ? (formSubmissions / visits) * 100 : 0));
            out.add(item);
        }
        return out;
    }

    /**
     * Visits, tool starts, tool submits and form submits of every page in TOOL_PAGES, most visited first.
     * Conversion Rate = Form Submit / Total Visits * 100
     */
    private ArrayNode fetchToolPerformance(String dateRange, String token) throws Exception {
        List<String> metrics = new ArrayList<>();
        metrics.add("metrics/visits");
        metrics.addAll(TOOL_START_METRICS);
        metrics.addAll(TOOL_SUBMIT_METRICS);
        metrics.add("metrics/event9");

        // The segment also returns other pages, so fetch enough rows to always include the tool pages
        ObjectNode body = buildDimensionRequestBody(dateRange, "variables/evar54", 200,
                metrics.toArray(new String[0]));
        ObjectNode segment = obj("type", "segment");
        segment.put("segmentId", TOOL_SEGMENT_ID);
        ((ArrayNode) body.get("globalFilters")).add(segment);
        JsonNode data = postJson(cfg.reports_endpoint(), body, token, cfg.api_key(), cfg.company_id());
        return parseToolPerformance(data);
    }

    /**
     * Form submissions (metrics/event9) of each page in MINI_FORMS, within the mini form segment,
     * in MINI_FORMS order. A page with no submissions in the date range reports 0.
     */
    private ArrayNode fetchMiniFormSubmissions(String dateRange, String token) throws Exception {
        // The segment also returns other pages, so fetch enough rows to always include the mini form pages
        ObjectNode body = buildDimensionRequestBody(dateRange, "variables/evar54", 200, "metrics/event9");
        ObjectNode segment = obj("type", "segment");
        segment.put("segmentId", MINI_FORM_SEGMENT_ID);
        ((ArrayNode) body.get("globalFilters")).add(segment);
        JsonNode data = postJson(cfg.reports_endpoint(), body, token, cfg.api_key(), cfg.company_id());

        ArrayNode rows = asArray(data.path("rows"));
        ArrayNode out = mapper.createArrayNode();
        for (String[] form : MINI_FORMS) {
            double submissions = 0;
            if (rows != null) {
                for (JsonNode row : rows) {
                    if (form[1].equals(text(row, "value"))) {
                        submissions = number(getIdx(asArray(row.path("data")), 0));
                        break;
                    }
                }
            }
            ObjectNode item = mapper.createObjectNode();
            item.put("form", form[0]);
            item.put("page", form[1]);
            item.put("formSubmissions", Math.round(submissions));
            out.add(item);
        }
        return out;
    }

    /**
     * Columns of a row: visits | one start metric per tool type | one submit metric per tool type | form submits.
     * A page only fills the start and submit column of its own tool type; the others hold 0 or a few
     * stray hits. The largest value of each group is therefore the page's own value.
     */
    static ArrayNode parseToolPerformance(JsonNode data) {
        ArrayNode out = new ArrayNode(JsonNodeFactory.instance);
        ArrayNode rows = asArray(data.path("rows"));
        if (rows == null) return out;
        int firstSubmit = 1 + TOOL_START_METRICS.size();
        int formSubmitColumn = firstSubmit + TOOL_SUBMIT_METRICS.size();

        for (JsonNode row : rows) {
            String page = text(row, "value");
            if (page == null || !TOOL_PAGES.contains(page)) continue;
            ArrayNode d = asArray(row.path("data"));
            double visits = number(getIdx(d, 0));
            double formSubmits = number(getIdx(d, formSubmitColumn));
            ObjectNode item = new ObjectNode(JsonNodeFactory.instance);
            item.put("toolPage", page);
            item.put("totalVisits", Math.round(visits));
            item.put("toolStarts", Math.round(largest(d, 1, firstSubmit)));
            item.put("toolSubmits", Math.round(largest(d, firstSubmit, formSubmitColumn)));
            item.put("formSubmits", Math.round(formSubmits));
            item.put("conversionRate", round2(visits > 0 ? (formSubmits / visits) * 100 : 0));
            out.add(item);
        }
        return out;
    }

    private static double largest(ArrayNode values, int from, int to) {
        double max = 0;
        for (int i = from; i < to; i++) max = Math.max(max, number(getIdx(values, i)));
        return max;
    }

    private ArrayNode fetchTopBlogs(String dateRange, String token) throws Exception {
        ObjectNode body = buildBlogDimensionRequestBody(dateRange, "variables/evar54", 11);
        JsonNode data = postJson(cfg.reports_endpoint(), body, token, cfg.api_key(), cfg.company_id());

        ArrayNode out = mapper.createArrayNode();
        ArrayNode rows = asArray(data.path("rows"));
        if (rows == null) return out;
        for (JsonNode row : rows) {
            if (out.size() >= 10) break;
            String title = text(row, "value");
            if (title == null || "unspecified".equalsIgnoreCase(title)) continue;
            ArrayNode d = asArray(row.path("data"));
            double visits = number(getIdx(d, 0));
            double leads = number(getIdx(d, 1));
            ObjectNode item = mapper.createObjectNode();
            item.put("title", title);
            item.put("visits", Math.round(visits));
            item.put("conversion", round2(visits > 0 ? (leads / visits) * 100 : 0));
            out.add(item);
        }
        return out;
    }

    // Top 10 blog categories by visits; one extra row is fetched so "Unspecified" can be dropped.
    private ArrayNode fetchTopBlogCategories(String dateRange, String token) throws Exception {
        ObjectNode body = buildBlogDimensionRequestBody(dateRange, "variables/evar34", 11);
        JsonNode data = postJson(cfg.reports_endpoint(), body, token, cfg.api_key(), cfg.company_id());

        ArrayNode out = mapper.createArrayNode();
        ArrayNode rows = asArray(data.path("rows"));
        if (rows == null) return out;

        // "% of total" is each category's share of the blog visits that have a category.
        // Most blog visits have none (the "Unspecified" row); counting those would put
        // every category near 0%.
        double totalVisits = number(getIdx(asArray(data.at("/summaryData/totals")), 0));
        for (JsonNode row : rows) {
            if ("unspecified".equalsIgnoreCase(text(row, "value"))) {
                totalVisits -= number(getIdx(asArray(row.path("data")), 0));
            }
        }

        for (JsonNode row : rows) {
            if (out.size() >= 10) break;
            String category = text(row, "value");
            if (category == null || "unspecified".equalsIgnoreCase(category)) continue;
            ArrayNode d = asArray(row.path("data"));
            double visits = number(getIdx(d, 0));
            double leads = number(getIdx(d, 1));
            ObjectNode item = mapper.createObjectNode();
            item.put("category", category);
            item.put("visits", Math.round(visits));
            item.put("percentOfTotal", round2(totalVisits > 0 ? (visits / totalVisits) * 100 : 0));
            item.put("conversion", round2(visits > 0 ? (leads / visits) * 100 : 0));
            out.add(item);
        }
        return out;
    }

    // Blog_Pages segment: metrics/visits ("Blog Traffic") and metrics/event9 ("Blog
    // Traffic Leads"), both scoped to the Blog_Pages segment, sorted desc by visits.
    private ObjectNode buildBlogDimensionRequestBody(String dateRange, String dimension, int limit) {
        return buildSegmentDimensionRequestBody(dateRange, dimension, limit, "Blog_Pages",
                "s200000889_6aeb06135a98f409ca688df6", "Blog Traffic", "Blog Traffic Leads");
    }

    // metrics/visits and metrics/event9, both scoped to one segment, sorted desc by visits.
    private ObjectNode buildSegmentDimensionRequestBody(String dateRange, String dimension, int limit,
                                                        String filterId, String segmentId,
                                                        String visitsName, String leadsName) {
        ObjectNode root = mapper.createObjectNode();
        root.put("rsid", cfg.rsid());

        ArrayNode globalFilters = mapper.createArrayNode();
        ObjectNode date = mapper.createObjectNode();
        date.put("type", "dateRange");
        date.put("dateRange", dateRange);
        globalFilters.add(date);
        root.set("globalFilters", globalFilters);

        ArrayNode metrics = mapper.createArrayNode();
        ObjectNode mVisits = obj("id", "metrics/visits");
        mVisits.set("filters", arr(filterId));
        mVisits.put("name", visitsName);
        metrics.add(mVisits);

        ObjectNode mLeads = obj("id", "metrics/event9");
        mLeads.set("filters", arr(filterId));
        mLeads.put("name", leadsName);
        metrics.add(mLeads);

        ObjectNode metricContainer = mapper.createObjectNode();
        metricContainer.set("metrics", metrics);

        ArrayNode metricFilters = mapper.createArrayNode();
        metricFilters.add(segmentFilter(filterId, segmentId));
        metricContainer.set("metricFilters", metricFilters);

        root.set("metricContainer", metricContainer);
        root.put("dimension", dimension);

        ObjectNode settings = mapper.createObjectNode();
        settings.put("limit", limit);
        settings.put("page", 0);
        root.set("settings", settings);

        ArrayNode sort = mapper.createArrayNode();
        ObjectNode sortItem = mapper.createObjectNode();
        sortItem.put("metric", "metrics/visits");
        sortItem.put("order", "desc");
        sort.add(sortItem);
        root.set("sort", sort);
        return root;
    }

    private <T> CompletableFuture<T> runSection(String name, Map<String, String> errors,
                                                Callable<T> task, T fallback) {
        return CompletableFuture.supplyAsync(() -> {
            try {
                return task.call();
            } catch (Exception ex) {
                log.warn("Traffic insights section {} failed: {}", name, ex.toString());
                errors.put(name, String.valueOf(ex.getMessage()));
                return fallback;
            }
        }, executor);
    }

    private ArrayNode fetchTrafficByChannel(String dateRange, String token) throws Exception {
        ObjectNode body = buildDimensionRequestBody(dateRange, "variables/marketingchannel", 6,
                "metrics/visits", "metrics/bounces", "metrics/event9");
        JsonNode data = postJson(cfg.reports_endpoint(), body, token, cfg.api_key(), cfg.company_id());

        ArrayNode out = mapper.createArrayNode();
        ArrayNode rows = asArray(data.path("rows"));
        if (rows == null) return out;
        for (JsonNode row : rows) {
            if (out.size() >= 5) break;
            String name = text(row, "value");
            if (name == null || "unspecified".equalsIgnoreCase(name)) continue;
            ObjectNode item = mapper.createObjectNode();
            item.put("channel", "Natural Search".equalsIgnoreCase(name) ? "Organic Search" : name);
            item.put("visits", Math.round(number(getIdx(asArray(row.path("data")), 0))));
            out.add(item);
        }
        return out;
    }

    private ArrayNode fetchTopLandingPages(String dateRange, String token) throws Exception {
        ObjectNode body = buildDimensionRequestBody(dateRange, "variables/evar54", 6,
                "metrics/visits", "metrics/entries", "metrics/bounces", "metrics/event9");
        JsonNode data = postJson(cfg.reports_endpoint(), body, token, cfg.api_key(), cfg.company_id());

        double totalVisits = number(getIdx(asArray(data.at("/summaryData/totals")), 0));
        ArrayNode out = mapper.createArrayNode();
        ArrayNode rows = asArray(data.path("rows"));
        if (rows == null) return out;
        for (JsonNode row : rows) {
            if (out.size() >= 5) break;
            String page = text(row, "value");
            if (page == null || "unspecified".equalsIgnoreCase(page)) continue;
            ArrayNode d = asArray(row.path("data"));
            double visits = number(getIdx(d, 0));
            double bounces = number(getIdx(d, 2));
            ObjectNode item = mapper.createObjectNode();
            item.put("page", page);
            item.put("visits", Math.round(visits));
            item.put("percentOfTotal", round2(totalVisits > 0 ? (visits / totalVisits) * 100 : 0));
            item.put("bounceRate", round2(visits > 0 ? (bounces / visits) * 100 : 0));
            out.add(item);
        }
        return out;
    }

    // Top 10 cities by visits; one extra row is fetched so "Unspecified" can be dropped.
    private ArrayNode fetchTopCities(String dateRange, String token) throws Exception {
        ObjectNode body = buildDimensionRequestBody(dateRange, "variables/geocity", 11, "metrics/visits");
        ObjectNode segment = obj("type", "segment");
        segment.put("segmentId", INDIA_SEGMENT_ID);
        ((ArrayNode) body.get("globalFilters")).add(segment);
        JsonNode data = postJson(cfg.reports_endpoint(), body, token, cfg.api_key(), cfg.company_id());

        ArrayNode out = mapper.createArrayNode();
        ArrayNode rows = asArray(data.path("rows"));
        if (rows == null) return out;

        // "Unspecified" (visits without a known city) is not shown, so it is not in the total either
        double total = number(getIdx(asArray(data.at("/summaryData/totals")), 0));
        for (JsonNode row : rows) {
            if ("unspecified".equalsIgnoreCase(text(row, "value"))) {
                total -= number(getIdx(asArray(row.path("data")), 0));
            }
        }

        for (JsonNode row : rows) {
            if (out.size() >= 10) break;
            String raw = text(row, "value");
            if (raw == null || "unspecified".equalsIgnoreCase(raw)) continue;
            int paren = raw.indexOf(" (");
            double visits = number(getIdx(asArray(row.path("data")), 0));
            ObjectNode item = mapper.createObjectNode();
            item.put("city", paren > 0 ? raw.substring(0, paren) : raw);
            item.put("visits", Math.round(visits));
            item.put("percentOfTotal", round2(total > 0 ? (visits / total) * 100 : 0));
            out.add(item);
        }
        return out;
    }

    private ObjectNode buildDimensionRequestBody(String dateRange, String dimension, String... metricIds) {
        return buildDimensionRequestBody(dateRange, dimension, 5, metricIds);
    }

    private ObjectNode buildDimensionRequestBody(String dateRange, String dimension, int limit, String... metricIds) {
        ObjectNode root = mapper.createObjectNode();
        root.put("rsid", cfg.rsid());

        ArrayNode globalFilters = mapper.createArrayNode();
        ObjectNode date = mapper.createObjectNode();
        date.put("type", "dateRange");
        date.put("dateRange", dateRange);
        globalFilters.add(date);
        root.set("globalFilters", globalFilters);

        ArrayNode metrics = mapper.createArrayNode();
        for (String id : metricIds) metrics.add(obj("id", id));
        ObjectNode metricContainer = mapper.createObjectNode();
        metricContainer.set("metrics", metrics);
        root.set("metricContainer", metricContainer);

        root.put("dimension", dimension);

        ObjectNode settings = mapper.createObjectNode();
        settings.put("limit", limit);
        settings.put("page", 0);
        root.set("settings", settings);

        ArrayNode sort = mapper.createArrayNode();
        ObjectNode sortItem = mapper.createObjectNode();
        sortItem.put("metric", metricIds[0]);
        sortItem.put("order", "desc");
        sort.add(sortItem);
        root.set("sort", sort);
        return root;
    }

    private static double round2(double v) {
        return Math.round(v * 100d) / 100d;
    }

    private ObjectNode fetchSiteMetrics(String dateRange, String token) throws Exception {
        ObjectNode body = buildSiteRequestBody(dateRange);
        JsonNode data = postJson(cfg.reports_endpoint(), body, token, cfg.api_key(), cfg.company_id());

        ObjectNode metrics = mapper.createObjectNode();
        ArrayNode filtered = asArray(data.at("/summaryData/filteredTotals"));
        ArrayNode totals = asArray(data.at("/summaryData/totals"));
        ArrayNode source = (filtered != null && filtered.size() > 0) ? filtered : totals;

        if (source == null || source.size() == 0) {
            log.warn("Site analytics summaryData arrays are empty: {}", data.path("summaryData").toString());
        } else {
            String[] keys = { "Page Views", "Unique Visitors", "Visits", "Entries", "Exits", "Bounces",
                    "Total Form Fills", "event132", "timespentvisit", "Avg. Engagement Time",
                    "Mobile Visits", "Non Mobile Visits",
                    "Overall FAQs Click", "Campaign FAQ Click", "Download Click", "Video played",
                    "event301", "event330", "cm200000889_6ab11e4986149c7c23a0bf29",
                    "event308", "event309", "event315", "Search Users", "Total Login",
                    "Mobile Logins", "Non Mobile Logins",
                    "Repeat Visitors", "New Visitors",
                    "Mobile Form Submits", "Non Mobile Form Submits" };
            for (int i = 0; i < keys.length; i++) {
                metrics.put(keys[i], number(getIdx(source, i)));
            }
            double pageViews = number(getIdx(source, 0));
            double visits = number(getIdx(source, 2));
            double bounces = number(getIdx(source, 5));
            double totalFormFills = number(getIdx(source, 6));
            metrics.put("Pages Per Session", visits > 0 ? pageViews / visits : 0);
            metrics.put("Bounce Rate", visits > 0 ? (bounces / visits) * 100 : 0);
            metrics.put("Conversion Rate", visits > 0 ? (totalFormFills / visits) * 100 : 0);
        }

        // Rows are per evar70 value; event58 is the last requested metric, so take the last data element
        ArrayNode rows = asArray(data.path("rows"));
        if (rows != null) {
            for (JsonNode row : rows) {
                String rowItemId = text(row, "itemId");
                JsonNode rowData = row.path("data");
                if (rowItemId == null || !rowData.isArray() || rowData.size() == 0) {
                    continue;
                }
                double lastValue = number(rowData.get(rowData.size() - 1));
                if ("2205506096".equals(rowItemId)) {
                    metrics.put("Android App Downloads", lastValue);
                } else if ("1202590612".equals(rowItemId)) {
                    metrics.put("IOS App Downloads", lastValue);
                }
            }
        }

        return metrics;
    }

    private ObjectNode buildSiteRequestBody(String dateRange) {
        ObjectNode root = mapper.createObjectNode();
        root.put("rsid", cfg.rsid());

        ArrayNode globalFilters = mapper.createArrayNode();
        ObjectNode date = mapper.createObjectNode();
        date.put("type", "dateRange");
        date.put("dateRange", dateRange);
        globalFilters.add(date);
        root.set("globalFilters", globalFilters);

        ArrayNode metrics = mapper.createArrayNode();
        metrics.add(obj("id", "metrics/pageviews"));
        metrics.add(obj("id", "metrics/visitors"));
        metrics.add(obj("id", "metrics/visits"));
        metrics.add(obj("id", "metrics/entries"));
        metrics.add(obj("id", "metrics/exits"));
        metrics.add(obj("id", "metrics/bounces"));
        metrics.add(obj("id", "metrics/event9"));
        metrics.add(obj("id", "metrics/event132"));
        metrics.add(obj("id", "metrics/timespentvisit"));
        metrics.add(obj("id", "metrics/timespentvisitor"));

        ObjectNode m10 = obj("id", "metrics/visits");
        m10.set("filters", arr("seg_mobile_phone_id"));
        m10.put("name", "Mobile Visits (Mobile Phone)");
        metrics.add(m10);

        ObjectNode m11 = obj("id", "metrics/visits");
        m11.set("filters", arr("seg_nonmobile_id"));
        m11.put("name", "Non-Mobile Visits (Not Mobile Phone)");
        metrics.add(m11);

        ObjectNode m12 = obj("id", "metrics/event143");
        m12.set("filters", arr("FAQs_click"));
        m12.put("name", "Overall FAQs Click");
        metrics.add(m12);

        ObjectNode m13 = obj("id", "metrics/event136");
        m13.put("name", "Campaign FAQ Click");
        metrics.add(m13);

        ObjectNode m14 = obj("id", "metrics/event134");
        m14.put("name", "Download Click");
        metrics.add(m14);

        ObjectNode m15 = obj("id", "metrics/event20");
        m15.put("name", "Video played");
        metrics.add(m15);

        metrics.add(obj("id", "metrics/event301"));
        metrics.add(obj("id", "metrics/event330"));
        metrics.add(obj("id", "cm200000889_6ab11e4986149c7c23a0bf29"));
        metrics.add(obj("id", "metrics/event308"));
        metrics.add(obj("id", "metrics/event309"));
        metrics.add(obj("id", "metrics/event315"));

        ObjectNode mSearch = obj("id", "metrics/visitors");
        mSearch.set("filters", arr("seg_search_users"));
        mSearch.put("name", "Search Users");
        metrics.add(mSearch);

        metrics.add(obj("id", "metrics/event48"));

        ObjectNode m18 = obj("id", "metrics/event48");
        m18.set("filters", arr("seg_mobile_phone"));
        m18.put("name", "Mobile Logins(Mobile Phone)");
        metrics.add(m18);

        ObjectNode m19 = obj("id", "metrics/event48");
        m19.set("filters", arr("seg_nonmobile"));
        m19.put("name", "Non-Mobile Logins (Not Mobile Phone)");
        metrics.add(m19);

        ObjectNode mRepeat = obj("id", "metrics/visitors");
        mRepeat.set("filters", arr("seg_repeat_visits"));
        mRepeat.put("name", "Repeat Visitors");
        metrics.add(mRepeat);

        ObjectNode mNew = obj("id", "metrics/visitors");
        mNew.set("filters", arr("seg_new_visits"));
        mNew.put("name", "New Visitors");
        metrics.add(mNew);

        ObjectNode mMobileForms = obj("id", "metrics/event9");
        mMobileForms.set("filters", arr("seg_mobile_phone_id"));
        mMobileForms.put("name", "Mobile Form Submits (Mobile Phone)");
        metrics.add(mMobileForms);

        ObjectNode mNonMobileForms = obj("id", "metrics/event9");
        mNonMobileForms.set("filters", arr("seg_nonmobile_id"));
        mNonMobileForms.put("name", "Non-Mobile Form Submits (Not Mobile Phone)");
        metrics.add(mNonMobileForms);

        // Must stay the last metric: fetchSiteMetrics reads the app downloads from each row's last value
        metrics.add(obj("id", "metrics/event58"));

        ObjectNode metricContainer = mapper.createObjectNode();
        metricContainer.set("metrics", metrics);

        ArrayNode metricFilters = mapper.createArrayNode();

        ObjectNode segMobileId = mapper.createObjectNode();
        segMobileId.put("id", "seg_mobile_phone_id");
        segMobileId.put("type", "segment");
        segMobileId.put("segmentId", "s200000889_69660e058d4296479e9be08d");
        metricFilters.add(segMobileId);

        ObjectNode segNonMobileId = mapper.createObjectNode();
        segNonMobileId.put("id", "seg_nonmobile_id");
        segNonMobileId.put("type", "segment");
        segNonMobileId.put("segmentId", "s200000889_69660e1ea6005a2f7804f32b");
        metricFilters.add(segNonMobileId);

        ObjectNode segMobilePhone = mapper.createObjectNode();
        segMobilePhone.put("id", "seg_mobile_phone");
        segMobilePhone.put("type", "segment");
        segMobilePhone.put("segmentId", "s200000889_6a4b4df559314d1f94172735");
        metricFilters.add(segMobilePhone);

        ObjectNode segNonMobile = mapper.createObjectNode();
        segNonMobile.put("id", "seg_nonmobile");
        segNonMobile.put("type", "segment");
        segNonMobile.put("segmentId", "s200000889_6a4b4e429879a70c95e90d03");
        metricFilters.add(segNonMobile);

        metricFilters.add(segmentFilter("seg_repeat_visits", "s200000889_5a27835605871b0ff7e5e0d0"));
        metricFilters.add(segmentFilter("seg_new_visits", "s200000889_573ae39ee4b0218332bd0907"));
        metricFilters.add(segmentFilter("seg_search_users", "s200000889_6ab0e8e9fb296300ab0b30d3"));

        ObjectNode segFaq = mapper.createObjectNode();
        segFaq.put("id", "FAQs_click");
        segFaq.put("type", "segment");
        segFaq.put("segmentId", "s200000889_697327318864ef5c3c4f79f7");
        metricFilters.add(segFaq);

        metricContainer.set("metricFilters", metricFilters);
        root.set("metricContainer", metricContainer);
        root.put("dimension", "variables/evar70");
        return root;
    }


    // === Helpers ===

    private ObjectNode segmentFilter(String id, String segmentId) {
        ObjectNode f = mapper.createObjectNode();
        f.put("id", id);
        f.put("type", "segment");
        f.put("segmentId", segmentId);
        return f;
    }

    private static String nullTo(String fallback, String preferred) {
        return (preferred != null && !preferred.isBlank()) ? preferred : fallback;
    }

    private String buildDateRange(String start, String end) {
        return start + "T00:00:00.000/" + end + "T23:59:59.999";
    }

    private synchronized String getAccessToken() throws Exception {
        long now = System.currentTimeMillis();
        if (accessToken != null && now < (tokenExpiresAtMs - 60_000)) {
            return accessToken;
        }

        String scope = (cfg.scope() != null && !cfg.scope().isBlank())
                ? cfg.scope()
                : "openid,AdobeID,additional_info.projectedProductContext";

        String form = "grant_type=client_credentials"
                + "&client_id=" + url(cfg.client_id())
                + "&client_secret=" + url(cfg.client_secret())
                + "&scope=" + url(scope);

        HttpPost post = new HttpPost(cfg.ims_token_url());
        post.setEntity(new StringEntity(form, ContentType.APPLICATION_FORM_URLENCODED));

        try (CloseableHttpResponse resp = http.execute(post)) {
            int code = resp.getStatusLine().getStatusCode();
            if (code < 200 || code >= 300) {
                throw new IOException("IMS token HTTP " + code);
            }
            JsonNode json = mapper.readTree(resp.getEntity().getContent());
            String token = text(json, "access_token");
            if (token == null) {
                throw new IOException("IMS token response missing access_token");
            }
            int expiresIn = intOr(json, "expires_in", 3600);
            accessToken = token;
            tokenExpiresAtMs = System.currentTimeMillis() + expiresIn * 1000L;
            return accessToken;
        }
    }

    private JsonNode postJson(String url, JsonNode body, String bearer, String apiKey, String companyId) throws Exception {
        return postJson(url, body, bearer, apiKey, companyId, cfg.socket_timeout_ms());
    }

    /** postJson that waits up to socketTimeoutMs for Adobe's reply instead of the configured read timeout. */
    private JsonNode postJson(String url, JsonNode body, String bearer, String apiKey, String companyId,
                              int socketTimeoutMs) throws Exception {
        HttpPost post = new HttpPost(url);
        post.setConfig(RequestConfig.custom()
                .setConnectTimeout(cfg.connect_timeout_ms())
                .setSocketTimeout(socketTimeoutMs)
                .build());
        post.setHeader("Authorization", "Bearer " + bearer);
        post.setHeader("x-api-key", apiKey);
        post.setHeader("x-proxy-global-company-id", companyId);
        post.setHeader("Content-Type", "application/json");
        post.setEntity(new StringEntity(body.toString(), ContentType.APPLICATION_JSON));

        try (CloseableHttpResponse resp = http.execute(post)) {
            int code = resp.getStatusLine().getStatusCode();
            JsonNode json = mapper.readTree(resp.getEntity().getContent());
            if (code < 200 || code >= 300) {
                String msg = json == null ? null : text(json.at("/error"), "message");
                if (msg == null && json != null && json.hasNonNull("errorCode")) {
                    // Report errors: errorDetails holds Adobe's internal request (company, login, part of the
                    // access token). It goes to the log only, never into the message the browser receives.
                    log.warn("Reports API HTTP {}: {}", code, json);
                    msg = text(json, "errorCode") + ": " + json.path("errorDescription").asText("");
                }
                throw new ReportsApiException(code, "Reports API HTTP " + code + ": " + (msg != null ? msg : String.valueOf(json)));
            }
            return json;
        }
    }

    /**
     * postJson that tries again when Adobe fails for a moment: "too many requests" (429), a 5xx, a
     * dropped connection or an unreadable reply. Up to 3 tries, waiting 2 s and then 4 s; a timeout
     * is tried only once more. Other errors (e.g. 400 bad request) are thrown at once.
     */
    private JsonNode postJsonWithRetry(String url, JsonNode body, String bearer, String apiKey, String companyId)
            throws Exception {
        return postJsonWithRetry(url, body, bearer, apiKey, companyId, cfg.socket_timeout_ms());
    }

    private JsonNode postJsonWithRetry(String url, JsonNode body, String bearer, String apiKey, String companyId,
                                       int socketTimeoutMs) throws Exception {
        for (int attempt = 1; ; attempt++) {
            try {
                return postJson(url, body, bearer, apiKey, companyId, socketTimeoutMs);
            } catch (IOException ex) {
                boolean temporary = !(ex instanceof ReportsApiException) || ((ReportsApiException) ex).isTemporary();
                int maxAttempts = ex instanceof java.net.SocketTimeoutException ? 2 : 3;
                if (!temporary || attempt >= maxAttempts) throw ex;
                log.warn("Reports API attempt {} failed, trying again: {}", attempt, ex.toString());
                Thread.sleep(2000L * attempt);
            }
        }
    }

    /** Adobe answered with an error status. */
    private static class ReportsApiException extends IOException {
        private static final long serialVersionUID = 1L;
        private final int status;

        ReportsApiException(int status, String message) {
            super(message);
            this.status = status;
        }

        boolean isTemporary() {
            return status == 429 || status >= 500;
        }
    }

    /**
     * MAIN BODY updated:
     * - Adds event132/event143/event136/event134/event20
     * - Adds metricFilter FAQs_click
     * - Uses MATCH vs CONTAINS depending on isCampaign
     */
    private ObjectNode buildMainRequestBody(String dateRange, String pageUrl, String isCampaign,
                                            String rsid, String evarId,
                                            String mobileSegId, String nonMobileSegId,
                                            String faqsClickSegId , String isOrganic) {

        ObjectNode root = mapper.createObjectNode();
        root.put("rsid", rsid);

        ArrayNode globalFilters = mapper.createArrayNode();
        ObjectNode date = mapper.createObjectNode();
        ObjectNode seg = mapper.createObjectNode();
        date.put("type", "dateRange");
        date.put("dateRange", dateRange);
        seg.put("type", "segment");
        seg.put("segmentId", "s200000889_5afecadd311b652145580ad7");
        globalFilters.add(date);
        boolean isOrganicFlag = Boolean.parseBoolean(isOrganic);
        
        System.out.println("Parsed isOrganicFlag = " + isOrganicFlag);

        if (isOrganicFlag) {
            globalFilters.add(seg);
        }
        root.set("globalFilters", globalFilters);

        ArrayNode metrics = mapper.createArrayNode();
        metrics.add(obj("id", "metrics/pageviews"));        // 0
        metrics.add(obj("id", "metrics/visitors"));         // 1
        metrics.add(obj("id", "metrics/visits"));           // 2
        metrics.add(obj("id", "metrics/entries"));          // 3
        metrics.add(obj("id", "metrics/exits"));            // 4
        metrics.add(obj("id", "metrics/bounces"));          // 5
        metrics.add(obj("id", "metrics/event9"));           // 6
        metrics.add(obj("id", "metrics/timespentvisit"));   // 7
        metrics.add(obj("id", "metrics/timespentvisitor")); // 8

        ObjectNode m9 = obj("id", "metrics/visits");
        m9.set("filters", arr("seg_mobile_phone_id"));
        m9.put("name", "Mobile Visits (Mobile Phone)");
        metrics.add(m9);                                    // 9

        ObjectNode m10 = obj("id", "metrics/visits");
        m10.set("filters", arr("seg_nonmobile_id"));
        m10.put("name", "Non-Mobile Visits (Not Mobile Phone)");
        metrics.add(m10);                                   // 10

        metrics.add(obj("id", "metrics/event8"));           // 11
        metrics.add(obj("id", "metrics/event132"));         // 12

        ObjectNode m13 = obj("id", "metrics/event143");     // 13
        m13.set("filters", arr("FAQs_click"));
        m13.put("name", "Overall FAQs Click");
        metrics.add(m13);

        ObjectNode m14 = obj("id", "metrics/event136");     // 14
        m14.put("name", "Campaign FAQ Click");
        metrics.add(m14);

        ObjectNode m15 = obj("id", "metrics/event134");     // 15
        m15.put("name", "Download Click");
        metrics.add(m15);

        ObjectNode m16 = obj("id", "metrics/event20");      // 16
        m16.put("name", "Video played");
        metrics.add(m16);

        ObjectNode metricContainer = mapper.createObjectNode();
        metricContainer.set("metrics", metrics);

        ArrayNode metricFilters = mapper.createArrayNode();

        ObjectNode segMobile = mapper.createObjectNode();
        segMobile.put("id", "seg_mobile_phone_id");
        segMobile.put("type", "segment");
        segMobile.put("segmentId", mobileSegId);
        metricFilters.add(segMobile);

        ObjectNode segNonMobile = mapper.createObjectNode();
        segNonMobile.put("id", "seg_nonmobile_id");
        segNonMobile.put("type", "segment");
        segNonMobile.put("segmentId", nonMobileSegId);
        metricFilters.add(segNonMobile);

        ObjectNode segFaq = mapper.createObjectNode();
        segFaq.put("id", "FAQs_click");
        segFaq.put("type", "segment");
        segFaq.put("segmentId", faqsClickSegId);
        metricFilters.add(segFaq);

        metricContainer.set("metricFilters", metricFilters);
        root.set("metricContainer", metricContainer);

        root.put("dimension", evarId);

        ObjectNode settings = mapper.createObjectNode();
        settings.put("limit", 10);
        settings.put("page", 0);
        root.set("settings", settings);

        ObjectNode search = mapper.createObjectNode();
        String safeUrl = pageUrl.replace("'", "\\'");
        boolean normalPage = pageUrl.contains(".html");
        if (normalPage) {
            search.put("clause", "(CONTAINS '" + safeUrl + "')");
        } else {
            search.put("clause",  "(MATCH '" + "https://www.asianpaints.com/" + "' OR CONTAINS'" + "https://www.asianpaints.com/?" +"')");
        }
        root.set("search", search);
        return root;
    }

    private ObjectNode buildPeakHourRequestBody(String dateRange, String rsid) {
        ObjectNode root = mapper.createObjectNode();
        root.put("rsid", rsid);

        ArrayNode globalFilters = mapper.createArrayNode();
        ObjectNode date = mapper.createObjectNode();
        date.put("type", "dateRange");
        date.put("dateRange", dateRange);
        globalFilters.add(date);
        root.set("globalFilters", globalFilters);

        ObjectNode metricContainer = mapper.createObjectNode();
        ArrayNode metrics = mapper.createArrayNode();
        metrics.add(obj("id", "metrics/visits"));
        metricContainer.set("metrics", metrics);
        root.set("metricContainer", metricContainer);

        root.put("dimension", "variables/timeparthourofday");

        ObjectNode settings = mapper.createObjectNode();
        settings.put("limit", 1);
        settings.put("page", 0);
        root.set("settings", settings);

        ArrayNode sort = mapper.createArrayNode();
        ObjectNode sortItem = mapper.createObjectNode();
        sortItem.put("metric", "metrics/visits");
        sortItem.put("order", "desc");
        sort.add(sortItem);
        root.set("sort", sort);

        return root;
    }

    /**
     * PDF download body to match Node.js:
     * - globalFilters: dateRange + campaign segment
     * - segmentContainer: a segment that equals evar6 == pageUrl  (FIXED: must include val)
     * - metric: event134
     * - dimension: evar96
     */
    private ObjectNode buildPdfDownloadRequestBody(String dateRange, String pageUrl, String rsid,
                                                   String campaignPdfSegmentId,
                                                   String pageEvarDim, String assetEvarDim) {
        ObjectNode root = mapper.createObjectNode();
        root.put("rsid", rsid);

        ArrayNode globalFilters = root.putArray("globalFilters");

        ObjectNode dr = globalFilters.addObject();
        dr.put("type", "dateRange");
        dr.put("dateRange", dateRange);

        ObjectNode seg = globalFilters.addObject();
        seg.put("type", "segment");
        seg.put("segmentId", campaignPdfSegmentId);

        ObjectNode segmentContainer = root.putObject("segmentContainer");
        ArrayNode segments = segmentContainer.putArray("segments");

        ObjectNode s0 = segments.addObject();
        s0.put("id", pageUrl);

        ObjectNode def = s0.putObject("definition");
        ObjectNode container = def.putObject("container");
        container.put("func", "container");
        container.put("context", "hits");

        ObjectNode pred = container.putObject("pred");
        pred.put("func", "val-eq");
        pred.put("dim", pageEvarDim);   // default variables/evar6
        pred.put("val", pageUrl);       // IMPORTANT: Node.js snippet was missing this

        ObjectNode metricContainer = root.putObject("metricContainer");
        ArrayNode metrics = metricContainer.putArray("metrics");
        ObjectNode m = metrics.addObject();
        m.put("id", "metrics/event134");
        m.put("name", "Download Clicks (event134)");

        root.put("dimension", assetEvarDim); // default variables/evar96

        ObjectNode settings = root.putObject("settings");
        settings.put("limit", 2000);
        settings.put("page", 0);
        settings.put("dimensionSort", "desc");
        settings.put("nonesBehavior", "exclude-nones");
        settings.put("countRepeatInstances", true);

        return root;
    }

    private MetricsAccumulator parseMainMetrics(JsonNode data) {
        MetricsAccumulator acc = new MetricsAccumulator();

        ArrayNode totals = asArray(data.at("/summaryData/totals"));
        ArrayNode filteredTotals = asArray(data.at("/summaryData/filteredTotals"));
        ArrayNode source = (filteredTotals != null && filteredTotals.size() > 0) ? filteredTotals : totals;

        if (source == null || source.size() == 0) {
            log.warn("Analytics summaryData arrays are empty: {}", data.path("summaryData").toString());
            acc.baseMetrics = mapper.createObjectNode();
            return acc;
        }

        String[] keys = new String[]{"Page Views", "Visitors", "Visits", "Entries", "Exits", "Bounces"};
        ObjectNode base = mapper.createObjectNode();
        for (int i = 0; i < keys.length && i < source.size(); i++) {
            base.put(keys[i], number(source.get(i)));
        }
        acc.baseMetrics = base;

        double visits = number(getIdx(source, 2));
        double bounces = number(getIdx(source, 5));

        acc.event9 = number(getIdx(source, 6));
        double timeSpentVisitor = number(getIdx(source, 8));

        acc.mobileVisits = number(getIdx(source, 9));
        acc.nonMobileVisits = number(getIdx(source, 10));

        acc.event8 = number(getIdx(source, 11));
        acc.formStartCount = acc.event8;

        // NEW indices to match Node.js
        acc.event132 = number(getIdx(source, 12));
        acc.faqClicked = number(getIdx(source, 13));
        acc.campaignFaqClicked = number(getIdx(source, 14));
        acc.downloadClick = number(getIdx(source, 15));
        acc.videoPlayed = number(getIdx(source, 16));

        acc.bounceRate = visits > 0 ? (bounces / visits) * 100 : 0;
        acc.conversionRate = visits > 0 ? (acc.event9 / visits) * 100 : 0;

        // Match Node.js (even though name suggests "visit", Node uses timespentvisitor)
        acc.avgTimePerVisitSeconds = timeSpentVisitor;

        acc.mobileVisitPct = visits > 0 ? (acc.mobileVisits / visits) * 100 : 0;
        acc.nonMobileVisitPct = visits > 0 ? (acc.nonMobileVisits / visits) * 100 : 0;

        return acc;
    }

    private String computePeakHourLabel(JsonNode peak) {
        JsonNode firstRow = peak.path("rows").isArray() && peak.path("rows").size() > 0
                ? peak.path("rows").get(0) : NullNode.getInstance();
        if (firstRow.isMissingNode() || firstRow.isNull()) return null;

        String itemIdStr = text(firstRow, "itemId");
        if (itemIdStr != null) {
            try {
                int hour = Integer.parseInt(itemIdStr);
                String fromIndex = formatHourLabel(hour);
                if (fromIndex != null) return fromIndex;
            } catch (NumberFormatException ignore) {
            }
        }
        String val = text(firstRow, "value");
        return (val != null && !val.isBlank()) ? val.trim() : null;
    }

    private static String formatHourLabel(int n) {
        if (n < 0 || n > 23) return null;
        String suffix = (n >= 12) ? "PM" : "AM";
        int twelve = ((n + 11) % 12) + 1;
        return twelve + ":00 " + suffix;
    }

    // "Jun 2026" -> "June 2026"; returns the original value if it doesn't parse
    private static String expandMonth(String value) {
        try {
            YearMonth ym = YearMonth.parse(value, DateTimeFormatter.ofPattern("MMM yyyy", Locale.ENGLISH));
            return ym.format(DateTimeFormatter.ofPattern("MMMM yyyy", Locale.ENGLISH));
        } catch (Exception e) {
            return value;
        }
    }

    // === tiny utils ===
    private static String url(String s) {
        return URLEncoder.encode(s, StandardCharsets.UTF_8);
    }

    private static String text(JsonNode n, String field) {
        JsonNode v = n.path(field);
        return v.isMissingNode() || v.isNull() ? null : v.asText(null);
    }

    private static int intOr(JsonNode n, String field, int def) {
        JsonNode v = n.path(field);
        return v.isInt() ? v.asInt() : def;
    }

    private static ArrayNode asArray(JsonNode n) {
        return (n != null && n.isArray()) ? (ArrayNode) n : null;
    }

    private static double number(JsonNode n) {
        return (n != null && n.isNumber()) ? n.asDouble() : 0d;
    }

    private static JsonNode getIdx(ArrayNode arr, int i) {
        return (arr != null && arr.size() > i) ? arr.get(i) : NullNode.getInstance();
    }

    private static ObjectNode obj(String k, String v) {
        ObjectNode o = new ObjectNode(JsonNodeFactory.instance);
        o.put(k, v);
        return o;
    }

    private static ArrayNode arr(String... items) {
        ArrayNode a = new ArrayNode(JsonNodeFactory.instance);
        for (String s : items) a.add(s);
        return a;
    }

    private static void requireNonBlank(String v, String name) {
        if (v == null || v.isBlank())
            throw new IllegalStateException("Missing configuration: " + name);
    }

    private static final class MetricsAccumulator {
        ObjectNode baseMetrics = new ObjectNode(JsonNodeFactory.instance);

        double bounceRate, conversionRate, avgTimePerVisitSeconds;
        double event9, event8, formStartCount;
        double mobileVisits, nonMobileVisits, mobileVisitPct, nonMobileVisitPct;
        String peakTrafficHourLabel;

        // NEW fields
        double event132, faqClicked, campaignFaqClicked, downloadClick, videoPlayed;
    }
}

