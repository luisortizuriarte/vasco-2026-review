# Virginia 2026 Climate Review — Interactive Dashboard (VaSCO)

A zero-build, static interactive dashboard exploring **2026 Virginia climate indicators** statewide and across all **6 official NOAA Climate Divisions** (`1951–2026`, 5 km NOAA NCEI `nClimGrid-Daily v1-0-0`).

## Architecture & Minimal Dependencies
- **No build step** (`npm`, Webpack, React, Vite, or Plotly are **not** needed).
- **1 external library:** [Leaflet 1.9.4](https://leafletjs.com/) (loaded from unpkg CDN) for the key-free Esri World Light Gray Canvas basemap and GeoJSON choropleth.
- **Custom pure-SVG charts:** The interactive 76-year Beeswarm plot, 4-card Historical Impact comparison, and 76-year Trend scrub chart are written in dependency-free vanilla JavaScript.
- **Total data payload:** `103.5 KB` (`data/va_climate_data.js`), containing simplified NOAA Climate Division boundaries and 76 years of metrics for Statewide + all 6 divisions.

## Live Dashboard
- **GitHub Pages:** https://luisortizuriarte.github.io/vasco-2026-review/

## Embedding in a Personal Website
Drop a responsive `<iframe>` into any HTML/Markdown/WordPress/Quarto page (append `?embed=1` for a slightly slimmer banner, and optionally `?region=STATE` or `?region=4404` to open a region by default):

```html
<iframe
  src="https://luisortizuriarte.github.io/vasco-2026-review/?embed=1"
  title="Virginia 2026 Climate Review — VaSCO"
  style="width: 100%; height: 760px; border: 1px solid #e2e8f0; border-radius: 10px;"
  loading="lazy"
></iframe>
```

## Replacing the VaSCO Logo Placeholder
Replace `assets/vasco-logo-placeholder.svg` with your official logo image (SVG or PNG), keeping the same filename or updating the two `<img src="assets/...">` paths in `index.html` (top banner + About Us modal).

## Refreshing Data When New 2026 Days Arrive
From `va_nclimgrid/`, run:
```powershell
python -m va_nclimgrid.cli fetch --start 2026-12 --end 2026-12
python build_va_summaries.py
python build_va_regional_summaries.py
python build_va_precip_impacts.py
python build_dashboard_data.py
```
This regenerates `dashboard/data/va_climate_data.js` and `dashboard/data/va_climate_data.json` cleanly with zero changes to the frontend code.
