package com.asianpaints.core.servlets;

import com.asianpaints.core.services.PageSpeedService;
import com.asianpaints.core.services.PageSpeedServiceConfig;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.apache.sling.api.SlingHttpServletRequest;
import org.apache.sling.api.SlingHttpServletResponse;
import org.apache.sling.api.servlets.SlingSafeMethodsServlet;
import org.osgi.service.component.annotations.Component;
import org.osgi.service.component.annotations.Reference;
import org.osgi.service.component.annotations.ReferenceCardinality;

import javax.servlet.Servlet;
import java.io.IOException;

@Component(service = Servlet.class, property = {
        "sling.servlet.paths=/bin/pagespeed",
        "sling.servlet.methods=GET"
})
public class PageSpeedServlet extends SlingSafeMethodsServlet {

    @Reference
    private PageSpeedService service;

    // read default_target_url to mirror Node's fallback behavior
    @Reference(cardinality = ReferenceCardinality.OPTIONAL)
    private PageSpeedServiceConfig cfg; // not directly injectable; see note below

    private final ObjectMapper mapper = new ObjectMapper();

    @Override
    protected void doGet(SlingHttpServletRequest req, SlingHttpServletResponse resp) throws IOException {
        resp.setContentType("application/json");

        String url = req.getParameter("url");
        // Mirror Node fallback: if missing or contains 'localhost', use TARGET_URL / default_target_url
        if (url == null || url.isBlank() || url.contains("localhost")) {
            // Since configs aren’t injected into servlets directly, prefer delegating the fallback logic
            // to a small helper in the service; for brevity, handle here via OSGi config read from service:
            try {
                ObjectNode data = service.fetchPageSpeedMetrics(
                        (url == null || url.contains("localhost")) ? getDefaultTargetUrl() : url);
                resp.getWriter().write(data.toString());
            } catch (Exception e) {
                writeError(resp, 500, e.getMessage());
            }
            return;
        }

        try {
            ObjectNode data = service.fetchPageSpeedMetrics(url);
            resp.getWriter().write(data.toString());
        } catch (Exception e) {
            writeError(resp, 500, e.getMessage());
        }
    }

    private void writeError(SlingHttpServletResponse resp, int status, String msg) throws IOException {
        resp.setStatus(status);
        ObjectNode err = mapper.createObjectNode();
        err.put("message", msg != null ? msg : "Failed to fetch PageSpeed metrics");
        resp.getWriter().write(err.toString());
    }

    private String getDefaultTargetUrl() {
        // In practice, keep default fallback entirely within the service using its config.
        // Provided here for completeness — you can remove this and push fallback to service.
        try {
            java.lang.reflect.Field f = service.getClass().getDeclaredField("cfg");
            f.setAccessible(true);
            Object c = f.get(service);
            if (c != null) {
                java.lang.reflect.Method m = c.getClass().getMethod("default_target_url");
                return (String) m.invoke(c);
            }
        } catch (Exception ignore) { }
        return "";
    }
}

