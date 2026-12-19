package com.asianpaints.core.services;

import org.osgi.service.metatype.annotations.AttributeDefinition;
import org.osgi.service.metatype.annotations.ObjectClassDefinition;

@ObjectClassDefinition(name = "Adobe Analytics Service Config")
public @interface AdobeAnalyticsServiceConfig {

    @AttributeDefinition(name = "Adobe Analytics Reports API Endpoint")
    String reports_endpoint() default "https://analytics.adobe.io/api/asianp1/reports";

    @AttributeDefinition(name = "Adobe IMS Token URL")
    String ims_token_url() default "https://ims-na1.adobelogin.com/ims/token/v3";

    @AttributeDefinition(name = "API Key (x-api-key)")
    String api_key();

    @AttributeDefinition(name = "Client ID (IMS)")
    String client_id();

    @AttributeDefinition(name = "Client Secret (IMS)")
    String client_secret();

    @AttributeDefinition(name = "Company ID (x-proxy-global-company-id)")
    String company_id();

    @AttributeDefinition(name = "Report Suite ID (RSID)")
    String rsid();

    @AttributeDefinition(name = "Dimension (e.g., eVar ID, like variables/evarXX)")
    String evar_id();

    @AttributeDefinition(name = "Mobile Segment ID (for visits filtered)")
    String mobile_segment_id() default "s200000889_69660e058d4296479e9be08d";

    @AttributeDefinition(name = "Non-Mobile Segment ID (for visits filtered)")
    String nonmobile_segment_id() default "s200000889_69660e1ea6005a2f7804f32b";

    @AttributeDefinition(name = "Connect Timeout (ms)")
    int connect_timeout_ms() default 3000;

    @AttributeDefinition(name = "Socket/Read Timeout (ms)")
    int socket_timeout_ms() default 20000;

    @AttributeDefinition(name = "Default Start Date (yyyy-MM-dd) when start is null")
    String default_start_date() default "2025-11-01";

    @AttributeDefinition(name = "Default End Date (yyyy-MM-dd) when end is null")
    String default_end_date() default "2025-11-13";

    String scope() default "openid,AdobeID,additional_info.projectedProductContext";

    String faqs_click_segment_id() default "s200000889_697327318864ef5c3c4f79f7";
    String campaign_pdf_segment_id() default "s200000889_697877aa8864ef5c3c4f9030";

    // Optional: if you want to keep configurable eVars used by PDF report
    String pdf_page_evar() default "variables/evar6";
    String pdf_asset_evar() default "variables/evar96";
}

