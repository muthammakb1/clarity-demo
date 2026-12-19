package com.asianpaints.core.services;

import com.fasterxml.jackson.databind.node.ObjectNode;

public interface PageSpeedService {
    /**
     * Fetches PageSpeed metrics for the given URL, making desktop and mobile requests.
     * @param targetUrl required unless servlet fallback is used
     * @return JSON: { "desktop": {...}, "mobile": {...} }
     */
    ObjectNode fetchPageSpeedMetrics(String targetUrl) throws Exception;
}

