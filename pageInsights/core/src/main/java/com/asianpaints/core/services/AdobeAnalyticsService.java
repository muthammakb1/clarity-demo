package com.asianpaints.core.services;


import com.fasterxml.jackson.databind.node.ObjectNode;

public interface AdobeAnalyticsService {
    /**
     * Mirrors Node's fetchPageInsightsMetrics({ start, end, pageUrl }).
     * @param start ISO date (yyyy-MM-dd) inclusive, can be null (configurable fallback)
     * @param end   ISO date (yyyy-MM-dd) inclusive, can be null (configurable fallback)
     * @param pageUrl required, the page URL to match in AA search clause
     * @return JSON object with { "pageAnalyticsMetrics": { ... } }
     */
    ObjectNode fetchPageInsightsMetrics(String start, String end, String pageUrl,
                                        String isCampaign, String isCampaignPdf, String isOrganic) throws Exception;

    /**
     * Fetches site-level metrics (page views, visitors, visits, entries, exits, bounces).
     * @param start   ISO date (yyyy-MM-dd), can be null (configurable fallback)
     * @param end     ISO date (yyyy-MM-dd), can be null (configurable fallback)
     * @return JSON object with { "siteAnalyticsMetrics": { ... } }
     */
    ObjectNode fetchSiteInsightsMetrics(String start, String end) throws Exception;

    /**
     * Fetches traffic by channel, top landing pages, top cities and site metrics in one merged response.
     * @return JSON object with { "trafficInsights": { ... } }
     */
    ObjectNode fetchTrafficInsightsMetrics(String start, String end) throws Exception;

    /**
     * Fetches search metrics (renamed/derived from site insights), top search keywords,
     * top clicks and searches-over-time in one merged response.
     * @return JSON object with { "searchInsights": { ... } }
     */
    ObjectNode fetchSearchInsightsMetrics(String start, String end) throws Exception;

    ObjectNode fetchSearchesOverTimeMetrics(String start) throws Exception;

    ObjectNode fetchChannelCampaignGeoMetrics(String start, String end) throws Exception;

    ObjectNode fetchCalculatorsToolsMetrics(String start, String end) throws Exception;

    /**
     * Fetches the top 10 blogs and top 10 blog categories (by visits, within the
     * Blog_Pages segment) in one merged response.
     * @return JSON object with { "blogsPerformance": { ... } }
     */
    ObjectNode fetchBlogsPerformanceMetrics(String start, String end) throws Exception;

}

