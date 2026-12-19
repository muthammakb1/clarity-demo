package com.asianpaints.core.services.impl;

import com.asianpaints.core.services.PageSpeedService;
import com.asianpaints.core.services.PageSpeedServiceConfig;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.*;
import org.apache.http.client.config.RequestConfig;
import org.apache.http.client.methods.CloseableHttpResponse;
import org.apache.http.client.methods.HttpGet;
import org.apache.http.impl.client.CloseableHttpClient;
import org.apache.http.impl.client.HttpClients;
import org.osgi.service.component.annotations.*;
import org.osgi.service.metatype.annotations.Designate;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.io.IOException;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.*;

@Component(service = PageSpeedService.class, immediate = true)
@Designate(ocd = PageSpeedServiceConfig.class)
public class PageSpeedServiceImpl implements PageSpeedService {

    private static final Logger log = LoggerFactory.getLogger(PageSpeedServiceImpl.class);

    private final ObjectMapper mapper = new ObjectMapper();
    private CloseableHttpClient http;
    private volatile PageSpeedServiceConfig cfg;
    private Set<String> categorySet;

    @Activate
    @Modified
    protected void activate(PageSpeedServiceConfig cfg) {
        this.cfg = cfg;
        this.categorySet = parseCategories(cfg.categories());
        RequestConfig rc = RequestConfig.custom()
                .setConnectTimeout(cfg.connect_timeout_ms())
                .setSocketTimeout(cfg.socket_timeout_ms())
                .build();
        this.http = HttpClients.custom().setDefaultRequestConfig(rc).build();
        log.info("PageSpeedService activated. Endpoint={}", cfg.endpoint());
    }

    @Deactivate
    protected void deactivate() {
        try {
            if (http != null) http.close();
        } catch (IOException e) {
            log.warn("Error closing HttpClient", e);
        }
    }

    @Override
    public ObjectNode fetchPageSpeedMetrics(String targetUrl) throws Exception {
        if (isBlank(cfg.api_key())) {
            throw new IllegalStateException("GOOGLE PSI API Key is not configured");
        }
        if (isBlank(targetUrl)) {
            throw new IllegalArgumentException("targetUrl is required");
        }

        // Sequential calls (desktop, mobile). Parallel is possible but not required.
        JsonNode desktopJson = fetchStrategy("desktop", targetUrl);
        JsonNode mobileJson  = fetchStrategy("mobile", targetUrl);

        // Validate presence of lighthouseResult like Node does
        if (desktopJson.path("lighthouseResult").isMissingNode() ||
                mobileJson.path("lighthouseResult").isMissingNode()) {
            log.error("PageSpeed response missing lighthouseResult: desktop={}, mobile={}",
                    desktopJson, mobileJson);
            throw new IOException("Unexpected PageSpeed response: missing lighthouseResult");
        }

        ObjectNode out = mapper.createObjectNode();
        out.set("desktop", mapLighthouseToMetrics(
                desktopJson.path("lighthouseResult"),
                desktopJson.path("loadingExperience")));
        out.set("mobile", mapLighthouseToMetrics(
                mobileJson.path("lighthouseResult"),
                mobileJson.path("loadingExperience")));
        return out;
    }

    // === Internal ===

    private JsonNode fetchStrategy(String strategy, String targetUrl) throws Exception {
        StringBuilder url = new StringBuilder(cfg.endpoint())
                .append("?url=").append(enc(targetUrl))
                .append("&key=").append(enc(cfg.api_key()))
                .append("&strategy=").append(enc(strategy));

        for (String c : categorySet) {
            url.append("&category=").append(enc(c));
        }

        HttpGet get = new HttpGet(url.toString());
        try (CloseableHttpResponse resp = http.execute(get)) {
            int code = resp.getStatusLine().getStatusCode();
            JsonNode json = mapper.readTree(resp.getEntity().getContent());
            if (code < 200 || code >= 300) {
                String msg = json.path("error").path("message").asText("PageSpeed API error (" + strategy + ")");
                log.error("PageSpeed API error ({}): {}", strategy, msg);
                throw new IOException(msg);
            }
            if (json.has("error")) { // explicit error check like Node
                String msg = json.path("error").path("message").asText("PageSpeed API error (" + strategy + ")");
                log.error("PageSpeed API error ({}): {}", strategy, msg);
                throw new IOException("PageSpeed API error (" + strategy + "): " + msg);
            }
            return json;
        }
    }

    private ObjectNode mapLighthouseToMetrics(JsonNode lighthouse, JsonNode loadingExperience) {
        if (lighthouse.isMissingNode() || lighthouse.path("categories").isMissingNode()) {
            log.error("Unexpected PageSpeed lighthouse object: {}", lighthouse);
            throw new IllegalStateException("Unexpected PageSpeed response: missing lighthouse categories");
        }

        ObjectNode out = mapper.createObjectNode();
        JsonNode audits = lighthouse.path("audits");

        // scores
        int perfScore = (int)Math.round(lighthouse.path("categories").path("performance").path("score").asDouble(0) * 100);
        int accScore  = (int)Math.round(lighthouse.path("categories").path("accessibility").path("score").asDouble(0) * 100);
        out.put("Performance Score", perfScore);
        out.put("Accessibility Score", accScore);

        // numeric helper
        java.util.function.Function<String, Double> getNumeric = id -> {
            JsonNode a = audits.path(id);
            return a.has("numericValue") ? a.get("numericValue").asDouble(0d) : 0d;
        };

        // INP: prefer lighthouse numeric, else field percentile
        double lighthouseInp = getNumeric.apply("interaction-to-next-paint");
        double fieldInp = loadingExperience.path("metrics").path("INTERACTION_TO_NEXT_PAINT").path("percentile").asDouble(0d);
        double inp = lighthouseInp > 0 ? lighthouseInp : fieldInp;

        out.put("fcp", getNumeric.apply("first-contentful-paint"));
        out.put("lcp", getNumeric.apply("largest-contentful-paint"));
        out.put("speedIndex", getNumeric.apply("speed-index"));
        out.put("inp", inp);
        out.put("cls", getNumeric.apply("cumulative-layout-shift"));
        out.put("tbt", getNumeric.apply("total-blocking-time"));
        out.put("interactive", getNumeric.apply("interactive"));

        // Accessibility audits (failed only; prioritized list, min 4)
        Set<String> impactful = new HashSet<>(Arrays.asList(
                "color-contrast", "image-alt", "label", "focusable-controls",
                "duplicate-id", "aria-allowed-attr", "aria-label"
        ));

        ObjectNode accAudits = mapper.createObjectNode();
        List<JsonNode> failed = new ArrayList<>();
        lighthouse.path("categories").path("accessibility").path("auditRefs").forEach(ref -> {
            String id = ref.path("id").asText();
            JsonNode audit = audits.path(id);
            if (audit.path("score").asDouble(1) == 0.0) failed.add(audit);
        });

        // first pass: only impactful
        for (JsonNode audit : failed) {
            String id = audit.path("id").asText();
            if (impactful.contains(id)) {
                accAudits.set(id, sliceAudit(audit));
            }
        }
        // fill up to 4
        if (accAudits.size() < 4) {
            for (JsonNode audit : failed) {
                String id = audit.path("id").asText();
                if (!accAudits.has(id)) {
                    accAudits.set(id, sliceAudit(audit));
                    if (accAudits.size() >= 4) break;
                }
            }
        }
        out.set("accessibility_audits", accAudits);
        return out;
    }

    private ObjectNode sliceAudit(JsonNode audit) {
        ObjectNode o = mapper.createObjectNode();
        o.put("title", audit.path("title").asText(null));
        o.put("description", audit.path("description").asText(null));
        o.put("score", audit.path("score").asDouble());
        JsonNode details = audit.path("details");
        if (!details.isMissingNode() && !details.isNull()) {
            o.set("details", details);
        } else {
            o.putNull("details");
        }
        return o;
    }

    private Set<String> parseCategories(String csv) {
        Set<String> set = new LinkedHashSet<>();
        if (csv != null) {
            for (String c : csv.split(",")) {
                String s = c.trim();
                if (!s.isEmpty()) set.add(s);
            }
        }
        return set.isEmpty() ? new LinkedHashSet<>(Arrays.asList("performance", "accessibility")) : set;
    }

    private static boolean isBlank(String s) { return s == null || s.trim().isEmpty(); }
    private static String enc(String s) { return URLEncoder.encode(s, StandardCharsets.UTF_8); }
}

