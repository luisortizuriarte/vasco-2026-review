# Virginia 2026 Climate Review (VaSCO)

Interactive static dashboard of **2026 Virginia climate indicators** statewide and across all **6 NOAA Climate Divisions** (`1951–2026`, NOAA NCEI `nClimGrid-Daily v1-0-0`, 5 km).

**Live Dashboard:** https://luisortizuriarte.github.io/vasco-2026-review/

## Dependencies
- [Leaflet 1.9.4](https://leafletjs.com/) (CDN) — interactive map and GeoJSON choropleth
- [Esri World Light Gray Canvas](https://www.arcgis.com/home/item.html?id=ed712cb1db3e4bae9e85329040fb9a49) — light basemap tiles
- [Figtree](https://fonts.google.com/specimen/Figtree) (Google Fonts CDN) — typography

## Embedding
```html
<iframe
  src="https://luisortizuriarte.github.io/vasco-2026-review/?embed=1"
  title="Virginia 2026 Climate Review — VaSCO"
  style="width: 100%; height: 760px; border: 1px solid #e2e8f0; border-radius: 10px;"
  loading="lazy"
></iframe>
```

## Notes
- **Logo (TODO):** The dashboard currently uses a temporary VaSCO logo. Once the final VaSCO logo is finalized, replace `assets/vasco-logo.png` (banner and About Us modal) and `assets/vasco-favicon.png` (browser tab icon) using the same filenames.
- **Data Refresh:** Regenerate `data/va_climate_data.js` and `data/va_climate_data.json` via `build_dashboard_data.py` after updating the `nClimGrid-Daily` summaries, then commit and push to `main`.
