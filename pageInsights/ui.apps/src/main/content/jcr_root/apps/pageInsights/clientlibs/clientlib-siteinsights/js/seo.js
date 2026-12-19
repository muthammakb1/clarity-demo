(function (App) {
    const helpers = App.helpers || {};
    const getCurrentPageUrlForApis = helpers.getCurrentPageUrlForApis;

    const SEO_CACHE_TTL_MS = 5 * 60 * 1000;
    const SEO_FETCH_TIMEOUT_MS = 12000;

    function resolveSeoApiBase() {
        const host = window.location.hostname || "";
        if (host.indexOf("asianpaints.com") !== -1) {
            return window.location.origin + "/apcolourcatalogue/seo_details.json";
        }

        if (host === "localhost" || host === "127.0.0.1") {
            return "http://localhost:4502/apcolourcatalogue/seo_details.json";
        }

        return window.location.origin + "/apcolourcatalogue/seo_details.json";
    }

    function getDefaultDate() {
        return moment().subtract(1, "month");
    }

    function getVersionString(dateMoment) {
        return dateMoment.format("MMMM-YYYY");
    }

    function getDisplayLabel(dateMoment) {
        return dateMoment.format("YYYY MMM");
    }

    function setSeoLoading(isLoading) {
        App.state = App.state || {};
        App.state.seoLoading = isLoading;

        const body = document.getElementById("seoDetailBody");
        if (body) {
            body.classList.toggle("is-loading", isLoading);
        }
    }

    function showNoDataMessage(show) {
        const noData = document.getElementById("seoNoDataMsg");
        if (noData) {
            noData.innerHTML = "<strong>Data Not found.</strong>";
            noData.style.display = show ? "block" : "none";
        }
    }

    function setMetricsSectionVisibility(show) {
        const metricsSection = document.querySelector("#seoDetailBody .detail-section--engagement");
        if (metricsSection) {
            metricsSection.style.display = show ? "block" : "none";
        }
    }

    function setMetric(id, value) {
        const el = document.getElementById(id);
        if (el) {
            el.textContent = value;
        }
    }

    function resetMetrics() {
        setMetric("seoClicks", "--");
        setMetric("seoImpressions", "--");
        setMetric("seoCTR", "--");
        setMetric("seoPosition", "--");
    }

    function normalizeNumberLike(value) {
        if (value === null || value === undefined || value === "") {
            return null;
        }

        if (typeof value === "number" && Number.isFinite(value)) {
            return value;
        }

        if (typeof value === "string") {
            const cleaned = value.replace(/,/g, "").replace(/%/g, "").trim();
            const parsed = Number(cleaned);
            return Number.isFinite(parsed) ? parsed : null;
        }

        return null;
    }

    function pickFirst(row, keys) {
        for (let i = 0; i < keys.length; i++) {
            if (row[keys[i]] !== undefined && row[keys[i]] !== null && row[keys[i]] !== "") {
                return row[keys[i]];
            }
        }
        return null;
    }

    function formatInteger(value) {
        const n = normalizeNumberLike(value);
        return n === null ? "--" : Math.round(n).toLocaleString("en-IN");
    }

    function formatPercent(value) {
        const n = normalizeNumberLike(value);
        if (n === null) return "--";
        return n.toFixed(2) + "%";
    }

    function formatDecimal(value) {
        const n = normalizeNumberLike(value);
        if (n === null) return "--";
        return n.toFixed(2);
    }

    function renderSeoData(dataRows) {
        if (!dataRows || !dataRows.length) {
            setMetricsSectionVisibility(false);
            resetMetrics();
            showNoDataMessage(true);
            return;
        }

        setMetricsSectionVisibility(true);

        const row = dataRows[0] || {};
        const clicks = pickFirst(row, ["Clicks", "clicks"]);
        const impressions = pickFirst(row, ["Impressions", "impressions"]);
        const ctr = pickFirst(row, ["CTR", "ctr"]);
        const avgPosition = pickFirst(row, ["Average Position", "Avg Position", "average_position", "position"]);

        setMetric("seoClicks", formatInteger(clicks));
        setMetric("seoImpressions", formatInteger(impressions));
        setMetric("seoCTR", formatPercent(ctr));
        setMetric("seoPosition", formatDecimal(avgPosition));
        showNoDataMessage(false);
    }

    function getPageUrlForSeo(inputUrl) {
        let pageUrl = inputUrl;

        if (typeof pageUrl !== "string" || !pageUrl.trim()) {
            pageUrl = window.location.href;
        }

        try {
            const parsed = new URL(pageUrl, window.location.origin);
            let path = parsed.pathname || "/";

            path = path.replace(/\.html$/, "");

            if (path === "/content/ap/en/home" || path === "/content/ap/en/home/") {
                path = "/";
            } else if (path.indexOf("/content/ap/en/home/") === 0) {
                path = "/" + path.slice("/content/ap/en/home/".length);
            }

            path = path.replace(/\/+/g, "/");
            if (path !== "/" && path.endsWith("/")) {
                path = path.slice(0, -1);
            }

            path =  "https://www.asianpaints.com" + path;
            if(path !== "https://www.asianpaints.com/") {
               return path + ".html";
            } else {
               return "" + path;
            }
            //return path;
        } catch (e) {
            return "https://www.asianpaints.com/";
        }
    }

    function getCacheEntry(cacheKey) {
        App.state = App.state || {};
        App.state.seoCache = App.state.seoCache || Object.create(null);

        const entry = App.state.seoCache[cacheKey];
        if (!entry) return null;

        if ((Date.now() - entry.ts) > SEO_CACHE_TTL_MS) {
            delete App.state.seoCache[cacheKey];
            return null;
        }

        return entry.data;
    }

    function setCacheEntry(cacheKey, data) {
        App.state = App.state || {};
        App.state.seoCache = App.state.seoCache || Object.create(null);
        App.state.seoCache[cacheKey] = {
            ts: Date.now(),
            data: data
        };
    }

    function fetchSeoMetrics(version, pageUrl = window.location.href) {
        App.state = App.state || {};

        const currentPageUrl = getPageUrlForSeo(pageUrl);
        const currentVersion = version || getVersionString(getDefaultDate());
        const cacheKey = currentPageUrl + "|" + currentVersion;

        const cached = getCacheEntry(cacheKey);
        if (cached) {
            renderSeoData(cached);
            App.state.lastSeoVersion = currentVersion;
            return Promise.resolve(cached);
        }

        if (App.state.seoRequestController) {
            App.state.seoRequestController.abort();
        }

        const controller = new AbortController();
        App.state.seoRequestController = controller;

        setSeoLoading(true);

        const url = resolveSeoApiBase() +
            "?pagePath=" + encodeURIComponent(currentPageUrl) +
            "&version=" + encodeURIComponent(currentVersion);

        const timeoutId = setTimeout(function () {
            controller.abort();
        }, SEO_FETCH_TIMEOUT_MS);

        return fetch(url, {
            method: "GET",
            headers: {
                Accept: "application/json"
            },
            signal: controller.signal
        })
            .then(function (res) {
                if (!res.ok) {
                    throw new Error("SEO API request failed: " + res.status);
                }
                return res.json();
            })
            .then(function (json) {
                const data = (json && Array.isArray(json.data)) ? json.data : [];
                setCacheEntry(cacheKey, data);
                App.state.lastSeoVersion = currentVersion;
                renderSeoData(data);
                return data;
            })
            .catch(function (err) {
                if (err && err.name === "AbortError") {
                    return [];
                }
                resetMetrics();
                showNoDataMessage(true);
                return [];
            })
            .finally(function () {
                clearTimeout(timeoutId);
                if (App.state.seoRequestController === controller) {
                    App.state.seoRequestController = null;
                }
                setSeoLoading(false);
            });
    }

    function showMonthPicker(input, currentDate, onApply) {
        const old = document.getElementById("seo-month-picker");
        if (old) old.remove();

        const sidebar = document.getElementById("metricsSidebar");
        if (!sidebar) return;

        const picker = document.createElement("div");
        picker.id = "seo-month-picker";
        picker.setAttribute("role", "dialog");

        picker.style.position = "absolute";
        picker.style.background = "#fff";
        picker.style.padding = "12px";
        picker.style.border = "1px solid #ddd";
        picker.style.borderRadius = "10px";
        picker.style.boxShadow = "0 4px 12px rgba(0,0,0,0.15)";
        picker.style.zIndex = "999999";

        sidebar.appendChild(picker);

        const rect = input.getBoundingClientRect();
        const sidebarRect = sidebar.getBoundingClientRect();

        picker.style.top = (rect.bottom - sidebarRect.top + 8) + "px";
        picker.style.left = (rect.left - sidebarRect.left) + "px";

        const today = moment();
        const currentYear = today.year();
        const currentMonth = today.month();

        const yearSelect = document.createElement("select");
        const monthSelect = document.createElement("select");

        for (let y = currentYear; y >= currentYear - 5; y--) {
            const opt = document.createElement("option");
            opt.value = String(y);
            opt.text = String(y);
            if (y === currentDate.year()) opt.selected = true;
            yearSelect.appendChild(opt);
        }

        function populateMonths(selectedYear) {
            monthSelect.innerHTML = "";

            moment.monthsShort().forEach(function (m, i) {
                let allow = false;
                if (selectedYear < currentYear) {
                    allow = true;
                } else if (selectedYear === currentYear && i < currentMonth) {
                    allow = true;
                }

                if (!allow) return;

                const opt = document.createElement("option");
                opt.value = String(i);
                opt.text = m;
                if (selectedYear === currentDate.year() && i === currentDate.month()) {
                    opt.selected = true;
                }
                monthSelect.appendChild(opt);
            });

            if (!monthSelect.value && monthSelect.options.length > 0) {
                monthSelect.selectedIndex = monthSelect.options.length - 1;
            }

            applyBtn.disabled = monthSelect.options.length === 0;
        }

        yearSelect.onchange = function () {
            populateMonths(Number(yearSelect.value));
        };

        const applyBtn = document.createElement("button");
        applyBtn.innerText = "Apply";
        applyBtn.style.marginTop = "10px";
        applyBtn.style.padding = "6px 14px";
        applyBtn.style.background = "#5b2d91";
        applyBtn.style.color = "#fff";
        applyBtn.style.border = "none";
        applyBtn.style.borderRadius = "6px";
        applyBtn.style.cursor = "pointer";

        applyBtn.onclick = function () {
            const monthValue = Number(monthSelect.value);
            const yearValue = Number(yearSelect.value);

            if (!Number.isFinite(monthValue) || !Number.isFinite(yearValue)) {
                return;
            }

            const newDate = moment({
                year: yearValue,
                month: monthValue
            });

            onApply(newDate);
            closePicker();
        };

        picker.appendChild(yearSelect);
        picker.appendChild(monthSelect);
        picker.appendChild(document.createElement("br"));
        picker.appendChild(applyBtn);

        populateMonths(currentDate.year());

        function cleanup() {
            document.removeEventListener("keydown", onKeyDown);
            document.removeEventListener("click", onOutsideClick);
        }

        function closePicker() {
            cleanup();
            picker.remove();
        }

        function onOutsideClick(e) {
            if (!picker.contains(e.target) && e.target !== input) {
                closePicker();
            }
        }

        function onKeyDown(e) {
            if (e.key === "Escape") {
                closePicker();
            }
        }

        setTimeout(function () {
            document.addEventListener("click", onOutsideClick);
            document.addEventListener("keydown", onKeyDown);
        }, 0);
    }

    function init() {
        const input = document.getElementById("seoDateRangeInput");
        if (!input || !window.moment) {
            return;
        }

        App.state = App.state || {};
        App.state.seoCache = App.state.seoCache || Object.create(null);

        let selectedDate = getDefaultDate();

        if (input.dataset.seoBound === "true") {
            if (App.state.lastSeoVersion) {
                fetchSeoMetrics(App.state.lastSeoVersion);
            }
            return;
        }

        input.dataset.seoBound = "true";
        input.value = getDisplayLabel(selectedDate);

        input.onclick = function (e) {
            e.stopPropagation();
            showMonthPicker(input, selectedDate, function (newDate) {
                selectedDate = newDate;
                input.value = getDisplayLabel(selectedDate);
                fetchSeoMetrics(getVersionString(selectedDate));
            });
        };

        fetchSeoMetrics(getVersionString(selectedDate));
    }

    App.seo = {
        init: init,
        fetchSeoMetrics: fetchSeoMetrics,
        getDefaultVersion: function () {
            return getVersionString(getDefaultDate());
        }
    };

})(window.App = window.App || {});
