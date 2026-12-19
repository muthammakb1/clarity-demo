package com.asianpaints.core.servlets;

import com.asianpaints.core.services.AdobeAnalyticsService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.apache.sling.api.SlingHttpServletRequest;
import org.apache.sling.api.SlingHttpServletResponse;
import org.apache.sling.api.servlets.SlingSafeMethodsServlet;
import org.osgi.service.component.annotations.Component;
import org.osgi.service.component.annotations.Reference;

import javax.servlet.Servlet;
import javax.servlet.http.Cookie;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.Set;

@Component(service = Servlet.class, property = {
        "sling.servlet.paths=/bin/analytics/page-insights",
        "sling.servlet.methods=GET"
})
public class PageInsightsServlet extends SlingSafeMethodsServlet {

    private static final Set<String> ALLOWED_REALM_ROLES = Set.of("app-IT", "app-brand", "app-marketing");

    @Reference
    private AdobeAnalyticsService analytics;

    private final ObjectMapper mapper = new ObjectMapper();

    @Override
    protected void doGet(SlingHttpServletRequest req, SlingHttpServletResponse resp) throws IOException {

        String start = req.getParameter("start");
        String end = req.getParameter("end");
        String pageUrl = req.getParameter("pageUrl");

        // NEW: align with
        String isCampaign = defaultIfBlank(req.getParameter("isCampaign"), "false");
        String isCampaignPdf = defaultIfBlank(req.getParameter("isCampaignPdf"), "false");
        String isOrganic = defaultIfBlank(req.getParameter("isOrganic") , "false");

        resp.setCharacterEncoding(StandardCharsets.UTF_8.name());
        resp.setContentType("application/json");

        try {
            String idToken = extractIdToken(req);
            if (idToken == null || idToken.isBlank()) {
                resp.setStatus(SlingHttpServletResponse.SC_UNAUTHORIZED);
                resp.getWriter().write(errorJson("MISSING_TOKEN", "Missing Keycloak id token").toString());
                return;
            }

            if (!hasAllowedRealmRole(idToken)) {
                resp.setStatus(SlingHttpServletResponse.SC_FORBIDDEN);
                resp.getWriter().write(errorJson("FORBIDDEN", "Insufficient realm role").toString());
                return;
            }

            // Call the new overload to match Node.js behavior
            ObjectNode data = analytics.fetchPageInsightsMetrics(start, end, pageUrl, isCampaign, isCampaignPdf , isOrganic);
            resp.setStatus(SlingHttpServletResponse.SC_OK);
            resp.getWriter().write(data.toString());

        } catch (IllegalArgumentException e) {
            // Missing/invalid query parameters should be 400
            resp.setStatus(SlingHttpServletResponse.SC_BAD_REQUEST);
            resp.getWriter().write(errorJson("BAD_REQUEST", e.getMessage()).toString());

        } catch (Exception e) {
            resp.setStatus(SlingHttpServletResponse.SC_INTERNAL_SERVER_ERROR);
            resp.getWriter().write(errorJson("INTERNAL_ERROR", e.getMessage()).toString());
        }
    }

    private ObjectNode errorJson(String code, String message) {
        ObjectNode error = mapper.createObjectNode();
        error.put("code", code);
        error.put("message", message);
        return error;
    }

    private static String defaultIfBlank(String val, String def) {
        return (val == null || val.isBlank()) ? def : val;
    }

    private String extractIdToken(SlingHttpServletRequest request) {
        return getCookieValue(request, "keycloak_authToken");
    }

    private boolean hasAllowedRealmRole(String idToken) {
        try {
            String[] jwtParts = idToken.split("\\.");
            if (jwtParts.length < 2) {
                return false;
            }

            byte[] payload = Base64.getUrlDecoder().decode(jwtParts[1]);
            JsonNode root = mapper.readTree(payload);
            JsonNode roles = root.path("realm_access").path("roles");

            if (!roles.isArray()) {
                return false;
            }

            for (JsonNode role : roles) {
                if (role.isTextual() && ALLOWED_REALM_ROLES.contains(role.asText())) {
                    return true;
                }
            }
            return false;
        } catch (Exception e) {
            return false;
        }
    }

    private static String getCookieValue(SlingHttpServletRequest request, String cookieName) {
        if (request == null || cookieName == null || cookieName.isBlank()) {
            return "";
        }

        Cookie[] cookies = request.getCookies();
        if (cookies == null) {
            return "";
        }

        for (Cookie cookie : cookies) {
            if (cookieName.equals(cookie.getName()) && cookie.getValue() != null && !cookie.getValue().isBlank()) {
                return cookie.getValue();
            }
        }
        return "";
    }
}