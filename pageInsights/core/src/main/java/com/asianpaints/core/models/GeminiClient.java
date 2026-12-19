package com.asianpaints.core.models;

import java.net.URI;
import java.net.http.*;

public class GeminiClient {
    private static final String API_URL = "https://generativelanguage.googleapis.com";

    public String getVisibilityScore(String content, String apiKey) throws Exception {
        String prompt = "Act as an AI Search Engine. Rate this content 0-100 for 'AI Visibility' based on structured data and clarity. Return ONLY a JSON object: {score: number, issues: []}. Content: " + content;

        String jsonPayload = "{ \"contents\": [{ \"parts\":[{ \"text\": \"" + prompt + "\" }] }] }";

        HttpClient client = HttpClient.newHttpClient();
        HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(API_URL + apiKey))
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(jsonPayload))
                .build();

        return client.send(request, HttpResponse.BodyHandlers.ofString()).body();
    }
}

