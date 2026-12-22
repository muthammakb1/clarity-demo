package com.asianpaints.core.servlets;

import com.asianpaints.core.services.AdobeAnalyticsService;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.apache.sling.api.SlingHttpServletRequest;
import org.apache.sling.api.SlingHttpServletResponse;
import org.apache.sling.api.servlets.SlingSafeMethodsServlet;
import org.osgi.service.component.annotations.Component;
import org.osgi.service.component.annotations.Reference;

import javax.servlet.Servlet;
import java.io.IOException;

/** YTD Performance on the Executive Summary: ?end=yyyy-MM-dd (the calendar's "to" date). */
@Component(service = Servlet.class, property = {
        "sling.servlet.paths=/bin/analytics/ytd-performance",
        "sling.servlet.methods=GET"
})
public class YtdPerformanceServlet extends SlingSafeMethodsServlet {

    @Reference
    private AdobeAnalyticsService analytics;

    private final ObjectMapper mapper = new ObjectMapper();

    @Override
    protected void doGet(SlingHttpServletRequest req, SlingHttpServletResponse resp) throws IOException {
        String end = req.getParameter("end");

        resp.setContentType("application/json");
        try {
            ObjectNode data = analytics.fetchYtdPerformanceMetrics(end);
            resp.getWriter().write(data.toString());
        } catch (IllegalArgumentException e) {
            writeError(resp, 400, e.getMessage());
        } catch (Exception e) {
            writeError(resp, 500, e.getMessage());
        }
    }

    private void writeError(SlingHttpServletResponse resp, int status, String message) throws IOException {
        resp.setStatus(status);
        ObjectNode error = mapper.createObjectNode();
        error.put("message", message);
        resp.getWriter().write(error.toString());
    }
}
