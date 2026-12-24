function renderSidebar(rootEl, handlers = {}) {
  // Load CSS
  function loadCSS(href) {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = href;
    document.head.appendChild(link);
  }

  // Load JS
  function loadJS(src) {
    const script = document.createElement("script");
    script.src = src;
    script.type = "text/javascript";
    document.body.appendChild(script);
  }

  // ---- Load all your assets ----
  setTimeout(function () {
    // Your AEM Clientlib CSS
    loadCSS("/etc.clientlibs/pageInsights/clientlibs/clientlib-insights.css");

    // Your AEM Clientlib JS
    loadJS("/etc.clientlibs/pageInsights/clientlibs/clientlib-insights.js?" + Date.now());
  }, 500);
  if (!rootEl) throw new Error('renderSidebar: rootEl is required');
  rootEl.innerHTML = `
      <div class="main-content">
          <button
            id="showMetricsBtn"
            class="cta-card"
            role="button"
            aria-label="Open Page Insights">
            <div class="cta-text">
              <h4>Page Insights</h4>
            </div>
            <div class="cta-media">
              <img
                src="/etc.clientlibs/pageInsights/clientlibs/clientlib-insights/resources/images/page-insight-icon.png"
                alt="icon"
                class="page-insights-logo"
              />
            </div>
          </button>
        </div>
      <div id="metricsSidebar" class="sidebar">
          <div class="sidebar-inner">
            <div class="sidebar-header">
              <div class="header-left">
                <img src="/etc.clientlibs/pageInsights/clientlibs/clientlib-insights/resources/images/kpmg-logo.svg" class="logo-img" alt="KPMG logo" />
                <div class="header-text">
                  <div class="brand-subtitle">Page Performance</div>
                </div>
              </div>

              <div class="header-right">
                <button id="headerBackBtn" class="header-back-btn" type="button">
                  <span><img src="/etc.clientlibs/pageInsights/clientlibs/clientlib-insights/resources/images/back-icon.svg" class="back-icon" /></span>
                  Back
                </button>
                <button id="closeBtn" class="close-btn" type="button">
                  ×
                </button>
              </div>
            </div>
            <!-- dummy class -->
            <!-- <div class="ccforms"></div>
            <div class="faq-list-container"></div>
            <div class="video-elem__thumbnail-img"></div>
            <div class="resource-list-container"></div> -->

            <div id="globalLoader" class="loader-container">
              <img id="customLoaderImage"
                src="/etc.clientlibs/pageInsights/clientlibs/clientlib-insights/resources/images/GIFImage.gif"
                alt="Loading spinner" class="custom-loader-image" />
            </div>

            <div id="metricSectionsContainer" class="metricSectionsContainer">
              <!-- OVERVIEW SCREEN -->
              <div id="metricsOverview" class="metrics-overview">
                <div class="overall-status-card">
                  <div class="overall-left">
                    <div>
                      <img class="critical-icon" src="/etc.clientlibs/pageInsights/clientlibs/clientlib-insights/resources/images/needs-Improvement.svg" />
                    </div>
                    <div>
                      <div class="overall-title">
                        <span class="overall-title-highlight">Critical Metrics</span>
                      </div>
                      <ul class="overall-list" id="overall-critical-points">
                        <li>
                          <div class="shimmer-card"></div>
                          <div class="critical-item" style="display:none"></div>
                        </li>
                        <li>
                          <div class="shimmer-card"></div>
                          <div class="critical-item" style="display:none"></div>
                        </li>
                        <li>
                          <div class="shimmer-card"></div>
                          <div class="critical-item" style="display:none"></div>
                        </li>
                      </ul>
                    </div>
                  </div>
                  <div class="overall-right">
                    <span class="status-pill status-pill--warning">Needs Improvement</span>
                  </div>
                </div>

                <div class="metric-card-grid">
                  <!-- Page Analytics card -->
                  <div class="metric-card metric-card--analytics" data-detail="pageAnalyticsDetail">
                    <div class="metric-header">
                      <div class="metric-card-main">
                        <div class="metric-card-left">
                          <div class="metric-icon-box">
                            <img src="/etc.clientlibs/pageInsights/clientlibs/clientlib-insights/resources/images/page-analytics.svg" alt="Page Analytics" />
                          </div>
                          <div>
                            <div class="metric-card-title">Page Analytics</div>
                          </div>
                        </div>
                        <div class="metric-card-arrow">
                          <img class="metric-card-arrow-image" src="/etc.clientlibs/pageInsights/clientlibs/clientlib-insights/resources/images/arrow.svg" alt="Open" />
                        </div>
                      </div>

                      <hr class="metric-divider" />

                      <div class="metric-card-footer">
                        <span class="metric-card-caption">
                          Traffic, Bounce, Conversion
                        </span>

                      </div>
                    </div>
                  </div>

                  <!-- Performance Metrics card -->
                  <div class="metric-card metric-card--performance" data-detail="performanceDetail">
                    <div class="metric-header">
                      <div class="metric-card-main">
                        <div class="metric-card-left">
                          <div class="metric-icon-box">
                            <img src="/etc.clientlibs/pageInsights/clientlibs/clientlib-insights/resources/images/performance-metrics.svg" alt="Performance Metrics" />
                          </div>
                          <div>
                            <div class="metric-card-title">
                              Performance Metrics
                            </div>
                          </div>
                        </div>
                        <div class="metric-card-arrow">
                          <img class="metric-card-arrow-image" src="/etc.clientlibs/pageInsights/clientlibs/clientlib-insights/resources/images/arrow.svg" alt="Open" />
                        </div>
                      </div>

                      <hr class="metric-divider" />

                      <div class="metric-card-footer">
                        <span class="metric-card-caption">Core Web Vitals</span>

                      </div>
                    </div>
                  </div>

                  <!-- Accessibility card -->
                  <div class="metric-card metric-card--accessibility" data-detail="accessibilityDetail">
                    <div class="metric-header">
                      <div class="metric-card-main">
                        <div class="metric-card-left">
                          <div class="metric-icon-box">
                            <img src="/etc.clientlibs/pageInsights/clientlibs/clientlib-insights/resources/images/accessibility-compliance.svg" alt="Accessibility Compliance" />
                          </div>
                          <div>
                            <div class="metric-card-title">
                              Accessibility Compliance
                            </div>
                          </div>
                        </div>
                        <div class="metric-card-arrow">
                          <img class="metric-card-arrow-image" src="/etc.clientlibs/pageInsights/clientlibs/clientlib-insights/resources/images/arrow.svg" alt="Open" />
                        </div>
                      </div>

                      <hr class="metric-divider" />

                      <div class="metric-card-footer">
                        <span class="metric-card-caption">WCAG Guidelines</span>

                      </div>
                    </div>
                  </div>

                  <!-- Site Insights card -->
                  <div class="metric-card metric-card--site-insights" data-href="/content/pageInsights/en/site-insights.html">
                    <span class="metric-card-badge"><svg width="10" height="10" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M12 0l2.6 9.4L24 12l-9.4 2.6L12 24l-2.6-9.4L0 12l9.4-2.6z"/></svg>New</span>
                    <div class="metric-header">
                      <div class="metric-card-main">

                        <div class="metric-card-left">
                          <div class="metric-icon-box">
                            <img src="/etc.clientlibs/pageInsights/clientlibs/clientlib-insights/resources/images/site-insights.svg" alt="Site Insights" />
                          </div>

                          <div>
                            <div class="metric-card-title">Site Insights</div>
                          </div>
                        </div>

                        <div class="metric-card-arrow">
                          <img
                            class="metric-card-arrow-image"
                            src="/etc.clientlibs/pageInsights/clientlibs/clientlib-insights/resources/images/arrow.svg"
                            alt="Open"
                          />
                        </div>

                      </div>

                      <hr class="metric-divider" />

                      <div class="metric-card-footer">
                        <span class="metric-card-caption">
                          Overview of website performance
                        </span>
                      </div>

                    </div>
                  </div>
                </div>
              </div>

              

              <!-- PAGE ANALYTICS DETAIL -->
              <div id="pageAnalyticsDetail" class="metric-detail">
                <div class="detail-header">
                  <div class="detail-header-left">
                    <div class="metric-icon-box">
                      <img src="/etc.clientlibs/pageInsights/clientlibs/clientlib-insights/resources/images/page-analytics.svg" alt="Page Analytics" />
                    </div>
                    <div>
                      <div class="detail-title">Page Analytics</div>
                      <div class="detail-subtitle">
                        Traffic, Bounce, Conversion
                      </div>
                    </div>
                  </div>
                  <div class="detail-header-right">
                    <div class="detail-date-range">
                      <input type="text" id="dateRangeInput" name="daterange" class="date-range-input" readonly />
                    </div>
                  </div>
                </div>

                <div class = "analytics-toggle">
                <button id = "overall-btn" class = "toggle-btn overlall-toggle-btn active">Overall</button>
                <button id = "organic-btn" class = "toggle-btn organic-toggle-btn">Organic</button>
                </div>
                <!-- detail-body (updated with IDs + icons) -->
                <div class="detail-body">
                  <section class="detail-section">
                    <div class="traffic-volume-section">
                      <h3>Traffic Volume</h3>

                      <div class="tv-cards">
                        <!-- Total Visits -->
                        <article class="tv-card" aria-label="Total Visits card">
                          <div class="tv-card__icon" aria-hidden="true">
                            <img src="/etc.clientlibs/pageInsights/clientlibs/clientlib-insights/resources/images/total-visits.svg" alt="image" />
                          </div>
                          <div class="tv-card__content">
                            <div class="tv-card__title">
                              Total Visits
                              <span id="totalVisitsValue" class="tv-card__value">--</span>
                            </div>
                          </div>
                        </article>

                        <!-- Unique Visit -->
                        <article class="tv-card" aria-label="Unique Visit card">
                          <div class="tv-card__icon" aria-hidden="true">
                            <img src="/etc.clientlibs/pageInsights/clientlibs/clientlib-insights/resources/images/unique-visits.svg" alt="image" />
                          </div>
                          <div class="tv-card__content">
                            <div class="tv-card__title">
                              Unique Visit
                              <span id="uniqueVisitsValue" class="tv-card__value">--</span>
                            </div>
                          </div>
                        </article>
                      </div>
                    </div>
                  </section>

                  <section class="detail-section detail-section--engagement">
                    <h3>Engagement Quality</h3>

                    <div class="detail-metrics-grid-engagement">

                      <!-- Form Start -->
                      <div class="metric-row metric-form-start">
                        <div class="metric-left">
                          <span class="metric-icon">
                            <img src="/etc.clientlibs/pageInsights/clientlibs/clientlib-insights/resources/images/form-start.svg" alt="Form Start" />
                          </span>
                          <span class="metric-label">Form Start</span>
                        </div>
                        <div class="metric-right">
                          <div class="metric-right-group">
                            <span class="metric-divider" aria-hidden="true"></span>
                            <span id="formStartValue" class="metric-value">--</span>
                          </div>
                        </div>
                      </div>

                      <!-- Form Submit -->
                      <div class="metric-row metric-form-submit">
                        <div class="metric-left">
                          <span class="metric-icon">
                            <img src="/etc.clientlibs/pageInsights/clientlibs/clientlib-insights/resources/images/form-submit.svg" alt="Form Submit" />
                          </span>
                          <span class="metric-label">Form Submit</span>
                        </div>
                        <div class="metric-right">
                          <div class="metric-right-group">
                            <span class="metric-divider" aria-hidden="true"></span>
                            <span id="formSubmitValue" class="metric-value">--</span>
                          </div>
                        </div>
                      </div>

                      <!-- Bounce Rate -->
                      <div class="metric-row metric-bounce">
                        <div class="metric-left">
                          <span class="metric-icon">
                            <img src="/etc.clientlibs/pageInsights/clientlibs/clientlib-insights/resources/images/bounce-rate.svg" alt="image" />
                          </span>
                          <span class="metric-label">Bounce Rate</span>
                        </div>
                        <div class="metric-right">
                          <div class="metric-right-group">
                            <span class="metric-divider" aria-hidden="true"></span>
                            <span id="bounceRateValue" class="metric-value">--</span>
                          </div>
                        </div>
                      </div>

                      <!-- Conversion Rate -->
                      <div class="metric-row metric-conversion">
                        <div class="metric-left">
                          <span class="metric-icon">
                            <img src="/etc.clientlibs/pageInsights/clientlibs/clientlib-insights/resources/images/convertion-rate.svg" alt="image" />
                          </span>
                          <span class="metric-label">Conversion Rate</span>
                        </div>
                        <div class="metric-right">
                          <div class="metric-right-group">
                            <span class="metric-divider" aria-hidden="true"></span>
                            <span id="conversionRateValue" class="metric-value">--</span>
                          </div>
                        </div>
                      </div>

                      <!-- Average Time spent -->
                      <div class="metric-row metric-average-time-spent">
                        <div class="metric-left">
                          <span class="metric-icon">
                            <img src="/etc.clientlibs/pageInsights/clientlibs/clientlib-insights/resources/images/avg-time-spent.svg" alt="image" />
                          </span>
                          <span class="metric-label">Average Time spent</span>
                        </div>
                        <div class="metric-right">
                          <div class="metric-right-group">
                            <span class="metric-divider" aria-hidden="true"></span>
                            <span id="averageTimeSpentValue" class="metric-value">--</span>
                          </div>
                        </div>
                      </div>

                      <!-- FAQ's Clicked -->
                      <div class="metric-row metric-faq-clicked">
                        <div class="metric-left">
                          <span class="metric-icon">
                            <img src="/etc.clientlibs/pageInsights/clientlibs/clientlib-insights/resources/images/form-submit.svg" alt="image" />
                          </span>
                          <span class="metric-label">FAQ's Clicked</span>
                        </div>
                        <div class="metric-right">
                          <div class="metric-right-group">
                            <span class="metric-divider" aria-hidden="true"></span>
                            <span id="faqClicked" class="metric-value">0</span>
                          </div>
                        </div>
                      </div>

                      <!-- Video's Played -->
                      <div class="metric-row metric-video-played" id="video-section">
                        <div class="metric-left">
                          <span class="metric-icon">
                            <img src="/etc.clientlibs/pageInsights/clientlibs/clientlib-insights/resources/images/form-start.svg" alt="image" />
                          </span>
                          <span class="metric-label">Video's Played</span>
                        </div>
                        <div class="metric-right">
                          <div class="metric-right-group">
                            <span class="metric-divider" aria-hidden="true"></span>
                            <span id="videoPlayed" class="metric-value">0</span>
                          </div>
                        </div>
                      </div>

                      <!-- PDF's Downloaded -->

                        <!-- <div class="group-section metric-grid metric-pdf-downloaded" id="pdf-section">
                          <div class="accordion">
                            <div class="accordion-header">
                              <div class="metric-row ">
                              <div class="metric-left">
                                <span class="metric-icon">
                                  <img src="/etc.clientlibs/pageInsights/clientlibs/clientlib-insights/resources/images/pdf_download.svg" alt="image" />
                                </span>
                                <span class="metric-label">PDF's Downloaded</span>
                              </div>
                              <div class="metric-right">
                                <div class="metric-right-group">
                                  <span class="metric-divider" aria-hidden="true"></span>
                                  <span class="pdf-val-cont"><span id="pdfdownloaded" class="metric-value">0</span><span class="accordion-arrow"></span></span>
                                </div>
                              </div> </div>
                            </div>
                            <div class="accordion-content">
                              <div id="pdf-element-card" class="element-card">
                              </div>
                            </div>
                          </div>
                        </div> -->

                        <div class="metric-row metric-pdf-downloaded" id="pdf-section">
                          <div class="metric-left">
                            <span class="metric-icon">
                              <img src="/etc.clientlibs/pageInsights/clientlibs/clientlib-insights/resources/images/pdf_download.svg" alt="image" />
                            </span>
                            <span class="metric-label">PDF's Downloaded</span>
                          </div>
                          <div class="metric-right">
                            <div class="metric-right-group">
                              <span class="metric-divider" aria-hidden="true"></span>
                              <span id="pdfdownloaded" class="metric-value">0</span>
                            </div>
                          </div>
                        </div>
                    </div>
                  </section>

                  <section class="detail-section detail-section--two-column">
                    <div class="device-distribution">
                      <h3>Device-wise Traffic Distribution</h3>
                      <div class="detail-metrics-grid-two-column">
                        <div class="metric-row">
                          <span class="metric-icon">
                            <img src="/etc.clientlibs/pageInsights/clientlibs/clientlib-insights/resources/images/mobile-visit.svg" alt="Mobile visits icon" />
                          </span>
                          <span class="metric-label">Mobile Visits</span>
                          <span class="metric-value" id="mobileVisitsPercent">--</span>
                        </div>
                        <div class="metric-row">
                          <span class="metric-icon">
                            <img src="/etc.clientlibs/pageInsights/clientlibs/clientlib-insights/resources/images/non-mobile-visit.svg" alt="Non-mobile visits icon" />
                          </span>
                          <span class="metric-label">Non Mobile Visits</span>
                          <span class="metric-value" id="nonMobileVisitsPercent">--</span>
                        </div>
                      </div>
                    </div>

                    <!-- <div class="behaviour-context">
          <h3>Behaviour Context</h3>
          <div class="detail-metrics-grid">
            <div class="metric-box metric-box--static metric-box--large">
              <div class="metric-box-header">
                <img
                  src="/etc.clientlibs/pageInsights/clientlibs/clientlib-insights/resources/images/peak-traffic-by-hour.svg"
                  class="peak-traff"
                  alt="Peak traffic by hour icon"
                />
                <div class="peak-traffic-by-hr-wrapper">
                  <span class="metric-label">Peak Traffic By Hour</span>
                  <span class="metric-value" id="peakTrafficHourValue">--</span>
                </div>
              </div>
            </div>
          </div>
        </div> -->
                  </section>
                </div>
              </div>
              
                          <!-- SEO DETAIL -->
            <div id="seoDetail" class="metric-detail">
              <div class="detail-header">

                <div class="detail-header-left">
                  <div class="metric-icon-box">
                    <svg width="32" height="32" fill="currentColor" viewBox="0 0 24 24">
                      <path d="M10 2a8 8 0 015.292 13.708l4 4-1.414 1.414-4-4A8 8 0 1110 2zm0 2a6 6 0 100 12 6 6 0 000-12z"/>
                    </svg>
                  </div>

                  <a href="/content/pageInsights/en/site-insights.html" target="_blank" rel="noopener" style="color:inherit; text-decoration:none">
                    <div class="detail-title">Site Insights</div>
                    <div class="detail-subtitle">
                      Overview of website performance
                    </div>
                  </a>
                </div>

                <div class="detail-header-right">
                  <div class="detail-date-range">
                    <input type="text" id="seoDateRangeInput" class="date-range-input" readonly />
                  </div>
                </div>

              </div>

              <div class="detail-body" id="seoDetailBody">

                <section class="detail-section detail-section--engagement mt-4">
                  <h3>Search Performance</h3>

                  <div class="detail-metrics-grid-engagement">

                    <div class="metric-row">
                      <div class="metric-left">
                          <span class="metric-icon">
                            <svg width="22" height="22" fill="currentColor" viewBox="0 0 24 24">
                              <path d="M5 3l14 9-6 2 2 6-3 1-2-6-5 4z"/>
                            </svg>

                          </span>
                          <span class="metric-label">Clicks</span>
                      </div>
                      <div class="metric-right">
                          <div class="metric-right-group">
                            <span class="metric-divider" aria-hidden="true"></span>
                            <span id="seoClicks" class="metric-value">--</span>
                          </div>
                      </div>
                    </div>

                    <div class="metric-row">
                      <div class="metric-left">
                          <span class="metric-icon">
                              <svg width="22" height="22" fill="currentColor" viewBox="0 0 24 24">
                                <path d="M12 5c-7 0-10 7-10 7s3 7 10 7 10-7 10-7-3-7-10-7zm0 11a4 4 0 110-8 4 4 0 010 8z"/>
                              </svg>
                            </span>
                          <span class="metric-label">Impressions</span>
                      </div>
                      <div class="metric-right">
                          <div class="metric-right-group">
                            <span class="metric-divider" aria-hidden="true"></span>
                          <span id="seoImpressions" class="metric-value">--</span>
                          </div>
                      </div>
                    </div>

                    <div class="metric-row">
                      <div class="metric-left">
                          <span class="metric-icon">
                              <svg width="22" height="22" fill="currentColor" viewBox="0 0 24 24">
                                <path d="M3 17l6-6 4 4 8-8v4h2V3h-8v2h4l-6 6-4-4-8 8z"/>
                              </svg>

                            </span>
                          <span class="metric-label">CTR</span>
                      </div>
                      <div class="metric-right">
                          <div class="metric-right-group">
                            <span class="metric-divider" aria-hidden="true"></span>
                          <span id="seoCTR" class="metric-value">--</span>
                          </div>
                      </div>
                    </div>

                    <div class="metric-row">
                      <div class="metric-left">
                          <span class="metric-icon">
                              <svg width="22" height="22" fill="currentColor" viewBox="0 0 24 24">
                                <path d="M4 21h4v-8H4v8zm6 0h4V3h-4v18zm6 0h4v-13h-4v13z"/>
                              </svg>
                            </span>
                          <span class="metric-label">Average Position</span>
                      </div>
                      <div class="metric-right">
                          <div class="metric-right-group">
                            <span class="metric-divider" aria-hidden="true"></span>
                            <span id="seoPosition" class="metric-value">--</span>
                          </div>
                      </div>
                    </div>

                  </div>
                </section>

                <div id="seoNoDataMsg" style="display:none; padding: 20px;">
                  No matching SEO data found for the given page.
                </div>

              </div>
            </div>

              <!-- PERFORMANCE DETAIL -->
              <div id="performanceDetail" class="metric-detail">
                <div class="detail-header">
                  <div class="detail-header-left">
                    <div class="metric-icon-box">
                      <img src="/etc.clientlibs/pageInsights/clientlibs/clientlib-insights/resources/images/performance-metrics.svg" alt="Performance Metrics" />
                    </div>
                    <div>
                      <div class="detail-title">Performance Metrics</div>
                      <div class="detail-subtitle">Core Web Vitals</div>
                    </div>
                  </div>
                  <div class="detail-header-right"></div>
                </div>

                <div class="detail-body">
                  <!-- Loader only for this tab -->
                  <div id="performanceTabLoader" class="loader-container"
                    style="display:none; justify-content:center; align-items:center;flex-direction: column;">
                    <img src="/etc.clientlibs/pageInsights/clientlibs/clientlib-insights/resources/images/GIFImage.gif"
                      alt="Loading spinner" class="custom-loader-image pagespeed-loader" />
                      <div id="status" class="status hidden" role="status" aria-live="polite">
                        <div class="progress">
                          <div id="bar" class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
                          </div>
                        </div>
                        <h3 class="status-title" id="statusTitle">Analyzing Accessibility...</h3>
                        <p class="status-msg" id="statusMsg">
                          Please wait while we analyze your site. This process typically takes about a minute.
                        </p>
                      </div>

                      <div id="errorContainer" class="error-container api-error-block hidden">
                        <h3 class="error-title">Something went wrong</h3>
                        <p class="error-msg">We couldn't analyze the site. Please try again.</p>
                        <button id="retryButton" class="retry-btn">Try Again</button>
                      </div>
                  </div>


                  <div id="performanceTabContent">
                    <!-- Performance Score card -->
                    <section class="detail-section--performance">
                      <h3>Performance Score</h3>

                      <div class="performance-score-widget" data-score="65">
                        <div class="gauge-container">
                          <svg class="gauge" viewBox="0 0 150 75" aria-hidden="true">
                            <defs>
                              <!-- Yellow gradient -->
                              <linearGradient id="perfYellowGradient" x1="0%" y1="0%" x2="0%" y2="100%">
                                <stop offset="0%" stop-color="#FFCE6C" />
                                <stop offset="100%" stop-color="#FCAF17" />
                              </linearGradient>

                              <!-- Violet gradient -->
                              <linearGradient id="perfPurpleGradient" x1="0%" y1="0%" x2="0%" y2="100%">
                                <stop offset="0%" stop-color="#9C5EFA" />
                                <stop offset="100%" stop-color="#512B8B" />
                              </linearGradient>
                            </defs>


                            <path class="gauge-yellow" d="M10,75 A65,65 0 0,1 140,75" stroke="url(#perfYellowGradient)" />
                            <path class="gauge-violet" d="M10,75 A65,65 0 0,1 140,75" stroke="url(#perfPurpleGradient)" />
                            <path class="gauge-inner-dashed" d="M25,75 A50,50 0 0,1 125,75" />
                          </svg>

                          <div class="score-overlay">
                            <div class="score-value">65</div>
                            <img class="score-quality-icon" src="/etc.clientlibs/pageInsights/clientlibs/clientlib-insights/resources/images/High-green.svg" alt="High" />
                          </div>
                        </div>
                      </div>

                      <div class="performance-toggle" role="tablist" aria-label="Device">
                        <button id="desktopBtn" class="toggle-btn desktop-toggle-btn active" type="button" role="tab"
                          aria-selected="true">
                          Desktop
                        </button>
                        <button id="mobileBtn" class="toggle-btn mobile-toggle-btn" type="button" role="tab"
                          aria-selected="false">
                          Mobile
                        </button>
                      </div>
                    </section>


                    <section class="detail-section--performance">
                      <h3>What's affecting performance</h3>
                      <div id="desktopMetrics" class="detail-metrics-grid"></div>
                    </section>
                  </div>
                </div>
              </div>

              <!-- ACCESSIBILITY DETAIL -->
              <div id="accessibilityDetail" class="metric-detail">
                <div class="detail-header">
                  <div class="detail-header-left">
                    <div class="metric-icon-box">
                      <img src="/etc.clientlibs/pageInsights/clientlibs/clientlib-insights/resources/images/accessibility-compliance.svg" alt="Accessibility Compliance" />
                    </div>
                    <div>
                      <div class="detail-title">
                        Accessibility Compliance
                      </div>
                      <div class="detail-subtitle">
                        Compliance Metrics
                      </div>
                    </div>
                  </div>
                  <div class="detail-header-right"></div>
                </div>

                <div class="detail-body">

                  <div id="accessibilityTabLoader" class="loader-container"
                    style="display:none; justify-content:center; align-items:center;flex-direction: column;">
                    <img src="/etc.clientlibs/pageInsights/clientlibs/clientlib-insights/resources/images/GIFImage.gif"
                      alt="Loading spinner" class="custom-loader-image pagespeed-loader" />
                      <div id="status" class="status hidden" role="status" aria-live="polite">
                        <div class="progress">
                          <div id="bar" class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
                          </div>
                        </div>
                        <h3 class="status-title" id="statusTitle">Analyzing Accessibility...</h3>
                        <p class="status-msg" id="statusMsg">
                          Please wait while we analyze your site. This process typically takes about a minute.
                        </p>
                      </div>
                      <div id="errorContainer" class="error-container api-error-block hidden">
                        <h3 class="error-title">Something went wrong</h3>
                        <p class="error-msg">We couldn't analyze the site. Please try again.</p>
                        <button id="retryButton" class="retry-btn">Try Again</button>
                      </div>
                  </div>


                  <div id="accessibilityTabContent">
                    <section class="detail-section--accessibility">
                      <h3>Accessibility Score</h3>

                      <div class="performance-score-widget" data-score="85">
                        <div class="gauge-container">
                          <svg class="gauge" viewBox="0 0 150 75" aria-hidden="true">
                            <defs>
                              <linearGradient id="accYellowGradient" x1="0%" y1="0%" x2="0%" y2="100%">
                                <stop offset="0%" stop-color="#FFCE6C" />
                                <stop offset="100%" stop-color="#FCAF17" />
                              </linearGradient>
                              <linearGradient id="accPurpleGradient" x1="0%" y1="0%" x2="0%" y2="100%">
                                <stop offset="0%" stop-color="#9C5EFA" />
                                <stop offset="100%" stop-color="#512B8B" />
                              </linearGradient>
                            </defs>

                            <path class="gauge-yellow" d="M10,75 A65,65 0 0,1 140,75" stroke="url(#accYellowGradient)" />
                            <path class="gauge-violet" d="M10,75 A65,65 0 0,1 140,75" stroke="url(#accPurpleGradient)" />
                            <path class="gauge-inner-dashed" d="M25,75 A50,50 0 0,1 125,75" />
                          </svg>

                          <div class="score-overlay">
                            <div class="score-value">85</div>
                            <img class="score-quality-icon" src="/etc.clientlibs/pageInsights/clientlibs/clientlib-insights/resources/images/High-green.svg" alt="High" />
                          </div>
                        </div>
                      </div>

                      <div class="performance-toggle accessibility-toggle" role="tablist" aria-label="Device">
                        <button class="toggle-btn active" type="button" role="tab" aria-selected="true" data-device="desktop">
                          Desktop
                        </button>
                        <button class="toggle-btn" type="button" role="tab" aria-selected="false" data-device="mobile">
                          Mobile
                        </button>
                      </div>
                    </section>
                    <div class="wcag-compliance-metrics">
                      <h3>Compliance Metrics</h3>
                      <div id="trafficMetricsContainer" class="metric-grid"></div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      `;
}
