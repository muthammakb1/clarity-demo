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

/** Monthly Performance on the Executive Summary: ?start=yyyy-MM-dd (the calendar's "from" date). */
@Component(service = Servlet.class, property = {
        "sling.servlet.paths=/bin/analytics/monthly-performance",
        "sling.servlet.methods=GET"
})
public class MonthlyPerformanceServlet extends SlingSafeMethodsServlet {

    @Reference
    private AdobeAnalyticsService analytics;

    private final ObjectMapper mapper = new ObjectMapper();

    @Override
    protected void doGet(SlingHttpServletRequest req, SlingHttpServletResponse resp) throws IOException {
        String start = req.getParameter("start");

        resp.setContentType("application/json");
        try {
            ObjectNode data = analytics.fetchMonthlyPerformanceMetrics(start);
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
