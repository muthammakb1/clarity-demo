# Site Insights — HTML / CSS / jQuery version

Open `index.html` in a browser (works straight from disk, no server or build step).

## Files
- `index.html` — main page (Executive Summary)
- `traffic-overview.html`, `search-insights.html`, `channel-campaign-geo.html`,
  `calculators-tools.html`, `blogs-performance.html`, `settings.html` — the other pages
- `css/main.css` — shared styles (layout, sidebar, header, date picker, KPI cards, tables, toasts)
- `css/<page>.css` — styles for each page
- `js/main.js` — shared behaviour: sidebar collapse, date range picker, KPI loading shimmer,
  toasts, "Download Report" PDF
- `js/charts.js` — donut and area charts (SVG, animated)
- `js/<page>.js` — chart data for each page
- `js/india-map.js` — India map outline data (from @svg-maps/india, CC BY 4.0)
- `js/vendor/` — jQuery 3, html2canvas, jsPDF (local copies, no CDN needed)

All data is hardcoded; nothing calls an API. Only the Inter font loads from Google Fonts.
