package com.asianpaints.core.services;

import org.osgi.service.metatype.annotations.AttributeDefinition;
import org.osgi.service.metatype.annotations.ObjectClassDefinition;

@ObjectClassDefinition(name = "PageSpeed Service Config")
public @interface PageSpeedServiceConfig {

    @AttributeDefinition(name = "API Endpoint")
    String endpoint() default "https://www.googleapis.com/pagespeedonline/v5/runPagespeed";

    @AttributeDefinition(name = "Google PSI API Key")
    String api_key();

    @AttributeDefinition(name = "Default TARGET_URL (fallback)")
    String default_target_url() default "";

    @AttributeDefinition(name = "Connect Timeout (ms)")
    int connect_timeout_ms() default 3000;

    @AttributeDefinition(name = "Socket/Read Timeout (ms)")
    int socket_timeout_ms() default 15000;

    @AttributeDefinition(name = "Include categories (comma-separated)")
    String categories() default "performance,accessibility";
}

