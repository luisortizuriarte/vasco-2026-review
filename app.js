/* Virginia 2026 Climate Review — Interactive Dashboard (Vanilla ES6 + Leaflet only) */
(function () {
  "use strict";

  const DATA = window.VA_CLIMATE_DATA;
  if (!DATA) {
    console.error("VA_CLIMATE_DATA not found. Run build_dashboard_data.py first.");
    return;
  }

  // Optional compact embed mode (?embed=1)
  const params = new URLSearchParams(window.location.search);
  if (params.get("embed") === "1") {
    document.body.classList.add("embed-mode");
  }

  // =========================================================================
  // COLOR PALETTES & INTERPOLATION (Colorblind-Safe, Presentation Standards)
  // =========================================================================
  const RAMPS = {
    warmSeq: [
      [0.0, "#FEF5E7"],
      [0.25, "#FAD7A0"],
      [0.55, "#F39C12"],
      [0.82, "#E74C3C"],
      [1.0, "#922B21"],
    ],
    coolSeq: [
      [0.0, "#EBF5FB"],
      [0.35, "#85C1E9"],
      [0.7, "#2980B9"],
      [1.0, "#154360"],
    ],
    drySeq: [
      [0.0, "#FDF5E6"],
      [0.35, "#DFC27D"],
      [0.7, "#BF812D"],
      [1.0, "#6E3B08"],
    ],
    wetSeq: [
      [0.0, "#E8F6F3"],
      [0.35, "#80CDC1"],
      [0.7, "#018571"],
      [1.0, "#014D41"],
    ],
    prcpDiv: [
      [0.0, "#8C510A"],
      [0.25, "#DFC27D"],
      [0.5, "#EAEDED"],
      [0.75, "#80CDC1"],
      [1.0, "#01665E"],
    ],
    tempDiv: [
      [0.0, "#154360"],
      [0.25, "#5DADE2"],
      [0.5, "#EAEDED"],
      [0.75, "#F1948A"],
      [1.0, "#922B21"],
    ],
  };

  function hexToRgb(hex) {
    const h = hex.replace("#", "");
    return [
      parseInt(h.slice(0, 2), 16),
      parseInt(h.slice(2, 4), 16),
      parseInt(h.slice(4, 6), 16),
    ];
  }

  function sampleRamp(rampKey, t) {
    const stops = RAMPS[rampKey];
    const x = Math.max(0, Math.min(1, t));
    for (let i = 0; i < stops.length - 1; i++) {
      const [p0, c0] = stops[i];
      const [p1, c1] = stops[i + 1];
      if (x >= p0 && x <= p1) {
        const f = p1 === p0 ? 0 : (x - p0) / (p1 - p0);
        const a = hexToRgb(c0);
        const b = hexToRgb(c1);
        const r = Math.round(a[0] + (b[0] - a[0]) * f);
        const g = Math.round(a[1] + (b[1] - a[1]) * f);
        const bl = Math.round(a[2] + (b[2] - a[2]) * f);
        return `rgb(${r},${g},${bl})`;
      }
    }
    return stops[stops.length - 1][1];
  }

  function rampGradientCss(rampKey) {
    const stops = RAMPS[rampKey].map(([p, c]) => `${c} ${Math.round(p * 100)}%`).join(", ");
    return `linear-gradient(to right, ${stops})`;
  }

  // =========================================================================
  // MAP INDICATOR DEFINITIONS
  // =========================================================================
  const INDICATORS = {
    tavg_ytd_anom: {
      label: "Annual Temp Anomaly (°F)",
      sub: "2026 Jan 1–Dec 19 vs. 1991–2020 normal",
      ramp: "warmSeq",
      domain: [1.5, 2.7],
      ticks: ["+1.5°F", "+2.1°F", "+2.7°F"],
      textColor: "#922B21",
      panelSeries: "tavg_ytd",
      impactCat: "temp",
      getValue: (r) => r.stats.tavg_ytd.anom,
      format: (v) => `${v >= 0 ? "+" : ""}${v.toFixed(2)}°F`,
      shortFormat: (v) => `${v >= 0 ? "+" : ""}${v.toFixed(1)}°F`,
      detail: (r) =>
        `Mean: ${r.stats.tavg_ytd.val26.toFixed(2)}°F (norm ${r.stats.tavg_ytd.norm.toFixed(1)}°F) • #${r.stats.tavg_ytd.rankHigh} warmest of ${DATA.meta.nYears}`,
    },
    tavg_winter_anom: {
      label: "Early Winter Anomaly (°F)",
      sub: "2026 Dec 1–19 vs. 1991–2020 normal",
      ramp: "warmSeq",
      domain: [2.8, 6.0],
      ticks: ["+2.8°F", "+4.4°F", "+6.0°F"],
      textColor: "#922B21",
      panelSeries: "tavg_winter",
      impactCat: "temp",
      getValue: (r) => r.stats.tavg_winter.anom,
      format: (v) => `${v >= 0 ? "+" : ""}${v.toFixed(2)}°F`,
      shortFormat: (v) => `${v >= 0 ? "+" : ""}${v.toFixed(1)}°F`,
      detail: (r) =>
        `Mean: ${r.stats.tavg_winter.val26.toFixed(1)}°F (norm ${r.stats.tavg_winter.norm.toFixed(1)}°F) • #${r.stats.tavg_winter.rankHigh} warmest`,
    },
    tavg_summer_anom: {
      label: "Summer Anomaly (°F)",
      sub: "2026 Jun–Aug vs. 1991–2020 normal",
      ramp: "warmSeq",
      domain: [0.6, 2.3],
      ticks: ["+0.6°F", "+1.5°F", "+2.3°F"],
      textColor: "#922B21",
      panelSeries: "tavg_summer",
      impactCat: "temp",
      getValue: (r) => r.stats.tavg_summer.anom,
      format: (v) => `${v >= 0 ? "+" : ""}${v.toFixed(2)}°F`,
      shortFormat: (v) => `${v >= 0 ? "+" : ""}${v.toFixed(1)}°F`,
      detail: (r) =>
        `Mean: ${r.stats.tavg_summer.val26.toFixed(1)}°F (norm ${r.stats.tavg_summer.norm.toFixed(1)}°F) • #${r.stats.tavg_summer.rankHigh} warmest`,
    },
    tavg_ytd_trend: {
      label: "76-Year Warming Rate (°F/dec)",
      sub: "1951–2026 OLS annual temperature trend",
      ramp: "warmSeq",
      domain: [0.28, 0.48],
      ticks: ["+0.28°/dec", "+0.38°/dec", "+0.48°/dec"],
      textColor: "#922B21",
      panelSeries: "tavg_ytd",
      impactCat: "temp",
      getValue: (r) => r.stats.tavg_ytd.trendDec,
      format: (v) => `+${v.toFixed(2)}°F/dec`,
      shortFormat: (v) => `+${v.toFixed(2)}°/dec`,
      detail: (r) =>
        `Total warming since 1951: +${r.stats.tavg_ytd.trendTotal.toFixed(1)}°F • Overnight lows: +${r.stats.tmin_ytd.trendDec.toFixed(2)}°F/dec`,
    },
    hot85_val: {
      label: "Days ≥ 85°F (2026)",
      sub: "Annual days with high ≥ 85°F",
      ramp: "warmSeq",
      domain: [25, 115],
      ticks: ["25 days", "70 days", "115 days"],
      textColor: "#922B21",
      panelSeries: "hot85",
      impactCat: "temp",
      getValue: (r) => r.stats.hot85.val26,
      format: (v) => `${v.toFixed(1)} days`,
      shortFormat: (v) => `${v.toFixed(0)} days`,
      detail: (r) =>
        `Normal: ${r.stats.hot85.norm.toFixed(1)} days (+${r.stats.hot85.anom.toFixed(1)} days) • Trend: +${r.stats.hot85.trendDec.toFixed(2)}/dec`,
    },
    hot90_val: {
      label: "Days ≥ 90°F (2026)",
      sub: "Annual days with high ≥ 90°F",
      ramp: "warmSeq",
      domain: [0, 52],
      ticks: ["0 days", "26 days", "52 days"],
      textColor: "#922B21",
      panelSeries: "hot90",
      impactCat: "temp",
      getValue: (r) => r.stats.hot90.val26,
      format: (v) => `${v.toFixed(1)} days`,
      shortFormat: (v) => `${v.toFixed(0)} days`,
      detail: (r) =>
        `Normal: ${r.stats.hot90.norm.toFixed(1)} days (+${r.stats.hot90.anom.toFixed(1)} days) • Trend: ${r.stats.hot90.trendDec >= 0 ? "+" : ""}${r.stats.hot90.trendDec.toFixed(2)}/dec`,
    },
    hot100_val: {
      label: "Days ≥ 100°F (2026)",
      sub: "Annual days with high ≥ 100°F",
      ramp: "warmSeq",
      domain: [0, 2.6],
      ticks: ["0 days", "1.3 days", "2.6 days"],
      textColor: "#922B21",
      panelSeries: "hot100",
      impactCat: "temp",
      getValue: (r) => r.stats.hot100.val26,
      format: (v) => `${v.toFixed(2)} days`,
      shortFormat: (v) => `${v.toFixed(1)} days`,
      detail: (r) =>
        `Normal: ${r.stats.hot100.norm.toFixed(2)} days (${r.stats.hot100.anom >= 0 ? "+" : ""}${r.stats.hot100.anom.toFixed(2)} days)`,
    },
    frz32_val: {
      label: "Freezing Nights ≤ 32°F (2026)",
      sub: "Annual nights with low ≤ 32°F",
      ramp: "coolSeq",
      domain: [45, 95],
      ticks: ["45 nights", "70 nights", "95 nights"],
      textColor: "#1B4F72",
      panelSeries: "frz32",
      impactCat: "temp",
      getValue: (r) => r.stats.frz32.val26,
      format: (v) => `${v.toFixed(1)} nights`,
      shortFormat: (v) => `${v.toFixed(0)} nights`,
      detail: (r) =>
        `Normal: ${r.stats.frz32.norm.toFixed(1)} nights (${r.stats.frz32.anom.toFixed(1)} nights) • Trend: ${r.stats.frz32.trendDec.toFixed(2)}/dec`,
    },
    prcp_pct_val: {
      label: "2026 Precipitation (% of Normal)",
      sub: "Jan 1–Dec 19 total relative to 1991–2020",
      ramp: "prcpDiv",
      domain: [75, 125],
      ticks: ["75%", "100%", "125%"],
      textColor: "#6E3B08",
      panelSeries: "prcp_ytd",
      impactCat: "precip",
      getValue: (r) => r.stats.prcp_pct.val26,
      format: (v) => `${v.toFixed(1)}%`,
      shortFormat: (v) => `${v.toFixed(0)}%`,
      detail: (r) =>
        `Total: ${r.stats.prcp_ytd.val26.toFixed(1)}" (norm ${r.stats.prcp_ytd.norm.toFixed(1)}") • #${r.stats.prcp_ytd.rankLow} driest`,
    },
    avg_dry_spell_val: {
      label: "Avg. Consecutive Dry Days",
      sub: "Mean dry-spell length (< 0.10\" rain)",
      ramp: "drySeq",
      domain: [4.5, 6.2],
      ticks: ["4.5 days", "5.4 days", "6.2 days"],
      textColor: "#6E3B08",
      panelSeries: "avg_dry_spell",
      impactCat: "precip",
      getValue: (r) => r.stats.avg_dry_spell.val26,
      format: (v) => `${v.toFixed(2)} days`,
      shortFormat: (v) => `${v.toFixed(1)} days`,
      detail: (r) =>
        `Normal: ${r.stats.avg_dry_spell.norm.toFixed(2)} days (${r.stats.avg_dry_spell.anom >= 0 ? "+" : ""}${r.stats.avg_dry_spell.anom.toFixed(2)} days) • Longest: ${r.stats.max_dry_spell.val26.toFixed(1)} days`,
    },
    extreme_2in_val: {
      label: "Extreme Rain Days ≥ 2.0\" (2026)",
      sub: "Grid-first annual days with precip ≥ 2.0\"",
      ramp: "wetSeq",
      domain: [0.2, 2.0],
      ticks: ["0.2 days", "1.1 days", "2.0 days"],
      textColor: "#015B4E",
      panelSeries: "extreme_2in",
      impactCat: "precip",
      getValue: (r) => r.stats.extreme_2in.val26,
      format: (v) => `${v.toFixed(2)} days`,
      shortFormat: (v) => `${v.toFixed(2)} days`,
      detail: (r) =>
        `Normal: ${r.stats.extreme_2in.norm.toFixed(2)} days • 76-yr trend: +${r.stats.extreme_2in.trendDec.toFixed(2)}/dec • Max 1-day: ${r.stats.rx1day.val26.toFixed(2)}"`,
    },
  };

  // Side-panel series metadata (powers interactive Beeswarm + 76-Year Trend chart!)
  const SERIES_META = {
    tavg_ytd: {
      label: "Annual Temp",
      fullTitle: "Annual Mean Temperature (Jan 1–Dec 19)",
      unit: "°F",
      fmt: (v) => `${v.toFixed(2)}°F`,
      axisFmt: (v) => `${v.toFixed(1)}°`,
      rankMode: "high",
      rankWord: "warmest",
      ramp: "tempDiv",
      pillTone: "is-warm",
      lineColor: "#E74C3C",
      areaColor: "rgba(231, 76, 60, 0.16)",
      binSteps: 18,
    },
    tavg_winter: {
      label: "Early Winter",
      fullTitle: "Early Winter Mean Temp (Dec 1–19)",
      unit: "°F",
      fmt: (v) => `${v.toFixed(1)}°F`,
      axisFmt: (v) => `${v.toFixed(0)}°`,
      rankMode: "high",
      rankWord: "warmest",
      ramp: "tempDiv",
      pillTone: "is-warm",
      lineColor: "#2980B9",
      areaColor: "rgba(41, 128, 185, 0.16)",
      binSteps: 18,
    },
    tavg_summer: {
      label: "Summer",
      fullTitle: "Summer Mean Temp (Jun–Aug)",
      unit: "°F",
      fmt: (v) => `${v.toFixed(1)}°F`,
      axisFmt: (v) => `${v.toFixed(0)}°`,
      rankMode: "high",
      rankWord: "warmest",
      ramp: "tempDiv",
      pillTone: "is-warm",
      lineColor: "#F39C12",
      areaColor: "rgba(243, 156, 18, 0.18)",
      binSteps: 16,
    },
    hot85: {
      label: "Days ≥85°F",
      fullTitle: "Days with High ≥ 85°F",
      unit: "days",
      fmt: (v) => `${v.toFixed(1)} days`,
      axisFmt: (v) => `${Math.round(v)}`,
      rankMode: "high",
      rankWord: "most ≥85°F days",
      ramp: "warmSeq",
      pillTone: "is-warm",
      lineColor: "#F39C12",
      areaColor: "rgba(243, 156, 18, 0.16)",
      binSteps: 16,
    },
    hot90: {
      label: "Days ≥90°F",
      fullTitle: "Days with High ≥ 90°F",
      unit: "days",
      fmt: (v) => `${v.toFixed(1)} days`,
      axisFmt: (v) => `${Math.round(v)}`,
      rankMode: "high",
      rankWord: "most ≥90°F days",
      ramp: "warmSeq",
      pillTone: "is-warm",
      lineColor: "#E74C3C",
      areaColor: "rgba(231, 76, 60, 0.16)",
      binSteps: 16,
    },
    hot100: {
      label: "Days ≥100°F",
      fullTitle: "Days with High ≥ 100°F",
      unit: "days",
      fmt: (v) => `${v.toFixed(2)} days`,
      axisFmt: (v) => `${v.toFixed(1)}`,
      rankMode: "high",
      rankWord: "most ≥100°F days",
      ramp: "warmSeq",
      pillTone: "is-warm",
      lineColor: "#922B21",
      areaColor: "rgba(146, 43, 33, 0.16)",
      binSteps: 14,
    },
    frz32: {
      label: "Freeze ≤32°F",
      fullTitle: "Freezing Nights (Tmin ≤ 32°F)",
      unit: "nights",
      fmt: (v) => `${v.toFixed(1)} nights`,
      axisFmt: (v) => `${Math.round(v)}`,
      rankMode: "low",
      rankWord: "fewest freezes",
      ramp: "coolSeq",
      pillTone: "",
      lineColor: "#2980B9",
      areaColor: "rgba(41, 128, 185, 0.16)",
      binSteps: 16,
    },
    prcp_ytd: {
      label: "Annual Precip",
      fullTitle: "Total Precipitation (Jan 1–Dec 19)",
      unit: "in",
      fmt: (v) => `${v.toFixed(1)}"`,
      axisFmt: (v) => `${Math.round(v)}"`,
      rankMode: "low",
      rankWord: "driest",
      ramp: "prcpDiv",
      pillTone: "is-wet",
      lineColor: "#018571",
      areaColor: "rgba(1, 133, 113, 0.16)",
      binSteps: 18,
    },
    avg_dry_spell: {
      label: "Avg Dry Spell",
      fullTitle: "Avg. Consecutive Dry Days (< 0.10\" rain)",
      unit: "days",
      fmt: (v) => `${v.toFixed(2)} days`,
      axisFmt: (v) => `${v.toFixed(1)}`,
      rankMode: "high",
      rankWord: "longest avg spell",
      ramp: "drySeq",
      pillTone: "is-dry",
      lineColor: "#A6611A",
      areaColor: "rgba(166, 97, 26, 0.18)",
      binSteps: 16,
    },
    extreme_2in: {
      label: "Extreme ≥2\"",
      fullTitle: "Extreme Precipitation Days (≥2.0\")",
      unit: "days",
      fmt: (v) => `${v.toFixed(2)} days`,
      axisFmt: (v) => `${v.toFixed(1)}`,
      rankMode: "high",
      rankWord: "most ≥2\" days",
      ramp: "wetSeq",
      pillTone: "is-wet",
      lineColor: "#018571",
      areaColor: "rgba(1, 133, 113, 0.16)",
      binSteps: 15,
    },
  };

  // =========================================================================
  // APPLICATION STATE
  // =========================================================================
  const state = {
    indicatorKey: "tavg_ytd_anom",
    selectedRegion: null, // null when side panel closed; 'STATE' or '4401'..'4406' when open
    panelSeries: "tavg_ytd",
    impactCat: "temp",
  };

  // DOM References
  const mapStage = document.querySelector(".map-stage");
  const indicatorSelect = document.getElementById("indicatorSelect");
  const statewideBtn = document.getElementById("statewideBtn");
  const stripOpenBtn = document.getElementById("stripOpenBtn");
  const stripMetricsEl = document.getElementById("stripMetrics");
  const stripHeadlineEl = document.getElementById("stripHeadline");
  const legendTitleEl = document.getElementById("legendTitle");
  const legendSubEl = document.getElementById("legendSub");
  const legendBarEl = document.getElementById("legendBar");
  const legendTicksEl = document.getElementById("legendTicks");

  const sidePanel = document.getElementById("sidePanel");
  const closePanelBtn = document.getElementById("closePanelBtn");
  const panelBadgeEl = document.getElementById("panelBadge");
  const panelTitleEl = document.getElementById("panelTitle");
  const regionPillsEl = document.getElementById("regionPills");
  const panelKpiGridEl = document.getElementById("panelKpiGrid");
  const beeswarmTitleEl = document.getElementById("beeswarmTitle");
  const beeswarmPillsEl = document.getElementById("beeswarmPills");
  const beeswarmReadoutEl = document.getElementById("beeswarmReadout");
  const beeswarmHostEl = document.getElementById("beeswarmHost");
  const impactToggleEl = document.getElementById("impactToggle");
  const impactGridEl = document.getElementById("impactGrid");
  const trendTitleEl = document.getElementById("trendTitle");
  const trendReadoutEl = document.getElementById("trendReadout");
  const trendHostEl = document.getElementById("trendHost");
  const downloadCsvBtn = document.getElementById("downloadCsvBtn");

  const aboutBtn = document.getElementById("aboutBtn");
  const logoTrigger = document.getElementById("logoTrigger");
  const aboutModal = document.getElementById("aboutModal");
  const closeAboutBtn = document.getElementById("closeAboutBtn");
  const closeAboutFooterBtn = document.getElementById("closeAboutFooterBtn");

  // =========================================================================
  // INITIALIZE LEAFLET MAP WITH KEY-FREE LIGHT BASEMAP (Esri Light Gray Canvas)
  // =========================================================================
  const map = L.map("map", {
    center: [37.55, -79.15],
    zoom: 7,
    zoomSnap: 0.25,
    zoomDelta: 0.5,
    minZoom: 6,
    maxZoom: 11,
    zoomControl: true,
    preferCanvas: false,
  });

  // Key-free Esri World Light Gray Base + subtle Reference labels
  L.tileLayer(
    "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}",
    {
      attribution: "Tiles &copy; Esri &mdash; Esri, DeLorme, NAVTEQ | Data: NOAA NCEI nClimGrid-Daily",
      maxZoom: 16,
    }
  ).addTo(map);

  L.tileLayer(
    "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}",
    {
      maxZoom: 16,
      opacity: 0.72,
      pane: "tilePane",
    }
  ).addTo(map);

  // Carefully staggered interior anchors + compact two-line labels so pills never collide
  const LABEL_ANCHORS = {
    4401: { lat: 37.08, lon: -76.62, text: "Tidewater" },
    4402: { lat: 37.52, lon: -77.82, text: "Eastern\nPiedmont" },
    4403: { lat: 37.05, lon: -79.18, text: "Western\nPiedmont" },
    4404: { lat: 38.78, lon: -78.02, text: "Northern" },
    4405: { lat: 38.04, lon: -79.48, text: "Central\nMountain" },
    4406: { lat: 36.92, lon: -81.32, text: "SW\nMountain" },
  };

  const divisionLayers = {};
  const labelMarkers = {};

  function getFillColor(regionObj, indKey) {
    const ind = INDICATORS[indKey];
    const v = ind.getValue(regionObj);
    const [d0, d1] = ind.domain;
    const t = (v - d0) / (d1 - d0);
    return sampleRamp(ind.ramp, t);
  }

  function basePolygonStyle(feature) {
    const code = feature.properties.code;
    const reg = DATA.regions[code];
    const isSelected = state.selectedRegion === code;
    return {
      fillColor: getFillColor(reg, state.indicatorKey),
      fillOpacity: isSelected ? 0.86 : 0.72,
      color: isSelected ? "#111827" : "#475569",
      weight: isSelected ? 3.4 : 1.35,
      opacity: 1,
    };
  }

  function tooltipHtml(code) {
    const reg = DATA.regions[code];
    const ind = INDICATORS[state.indicatorKey];
    const val = ind.getValue(reg);
    return `
      <div class="tt-head">
        <span class="tt-name">${reg.name}</span>
        <span class="tt-code">Div ${code}</span>
      </div>
      <div class="tt-value" style="color:${ind.textColor}">${ind.format(val)}</div>
      <div class="tt-detail">${ind.detail(reg)}</div>
      <div class="tt-cta">Click to inspect division charts →</div>
    `;
  }

  const geoLayer = L.geoJSON(DATA.climdivGeo, {
    style: basePolygonStyle,
    onEachFeature: (feature, layer) => {
      const code = feature.properties.code;
      divisionLayers[code] = layer;

      layer.bindTooltip(() => tooltipHtml(code), {
        sticky: true,
        direction: "top",
        offset: [0, -10],
        className: "va-tooltip",
      });

      layer.on({
        mouseover: (e) => {
          const lyr = e.target;
          lyr.setStyle({
            weight: 3.8,
            color: "#111827",
            fillOpacity: 0.9,
          });
          lyr.bringToFront();
        },
        mouseout: (e) => {
          geoLayer.resetStyle(e.target);
          // Re-assert selected border on top if another division is open
          if (state.selectedRegion && divisionLayers[state.selectedRegion]) {
            divisionLayers[state.selectedRegion].bringToFront();
          }
        },
        click: (e) => {
          L.DomEvent.stopPropagation(e);
          openRegionPanel(code);
        },
      });

      // Add compact static label pill at staggered non-overlapping interior anchor
      const anchor = LABEL_ANCHORS[code] || {
        lat: feature.properties.label_lat,
        lon: feature.properties.label_lon,
        text: DATA.regions[code].name,
      };
      const marker = L.marker([anchor.lat, anchor.lon], {
        interactive: false,
        keyboard: false,
        icon: L.divIcon({
          className: "div-label-icon",
          html: buildLabelHtml(code),
          iconSize: [0, 0],
        }),
      }).addTo(map);
      labelMarkers[code] = marker;
    },
  }).addTo(map);

  function buildLabelHtml(code) {
    const reg = DATA.regions[code];
    const ind = INDICATORS[state.indicatorKey];
    const val = ind.getValue(reg);
    const lbl = (LABEL_ANCHORS[code] && LABEL_ANCHORS[code].text) || reg.name;
    return `<div class="div-label-pill">
      <span class="div-label-name">${lbl}</span>
      <span class="div-label-val" style="color:${ind.textColor}">${ind.shortFormat(val)}</span>
    </div>`;
  }

  // Fit Virginia cleanly with nice breathing room around the banner, floating cards, and side panel
  const vaBounds = geoLayer.getBounds();
  function fitVirginiaToViewport(panelIsOpen, animate = false) {
    const vw = window.innerWidth;
    if (panelIsOpen && vw > 760) {
      const panelW = Math.round(sidePanel.getBoundingClientRect().width) || Math.min(560, Math.round(vw * 0.4));
      map.fitBounds(vaBounds, {
        paddingTopLeft: [18, 22],
        paddingBottomRight: [panelW + 18, 175],
        animate,
        duration: 0.35,
      });
    } else {
      map.fitBounds(vaBounds, {
        paddingTopLeft: [36, 28],
        paddingBottomRight: [36, 130],
        animate,
        duration: 0.35,
      });
    }
  }
  fitVirginiaToViewport(false, false);

  function refreshMapIndicator() {
    const ind = INDICATORS[state.indicatorKey];
    geoLayer.setStyle(basePolygonStyle);
    Object.keys(labelMarkers).forEach((code) => {
      labelMarkers[code].setIcon(
        L.divIcon({
          className: "div-label-icon",
          html: buildLabelHtml(code),
          iconSize: [0, 0],
        })
      );
    });
    if (state.selectedRegion && divisionLayers[state.selectedRegion]) {
      divisionLayers[state.selectedRegion].bringToFront();
    }

    // Update floating legend
    legendTitleEl.textContent = ind.label;
    legendSubEl.textContent = ind.sub;
    legendBarEl.style.background = rampGradientCss(ind.ramp);
    legendTicksEl.innerHTML = ind.ticks.map((t) => `<span>${t}</span>`).join("");
  }

  // =========================================================================
  // FLOATING STATEWIDE SNAPSHOT STRIP
  // =========================================================================
  function renderStatewideStrip() {
    const st = DATA.regions.STATE.stats;
    stripHeadlineEl.textContent = `#${st.tavg_ytd.rankHigh} Warmest Year Since ${DATA.meta.recordStart} (${st.tavg_ytd.anom >= 0 ? "+" : ""}${st.tavg_ytd.anom.toFixed(2)}°F)`;
    const tiles = [
      { val: `${st.tavg_ytd.val26.toFixed(1)}°F`, lbl: `YTD Mean (#${st.tavg_ytd.rankHigh})` },
      { val: `${st.hot90.val26.toFixed(1)} days`, lbl: `Days ≥90°F (${st.hot90.anom >= 0 ? "+" : ""}${st.hot90.anom.toFixed(0)})` },
      { val: `${st.frz32.val26.toFixed(1)} nights`, lbl: `Freezes (${st.frz32.anom >= 0 ? "+" : ""}${st.frz32.anom.toFixed(0)})` },
      { val: `${st.avg_dry_spell.val26.toFixed(1)} days`, lbl: `Avg Dry Spell (norm ${st.avg_dry_spell.norm.toFixed(1)})` },
    ];
    stripMetricsEl.innerHTML = tiles
      .map(
        (t) => `<div class="strip-tile">
          <div class="strip-tile-val">${t.val}</div>
          <div class="strip-tile-lbl">${t.lbl}</div>
        </div>`
      )
      .join("");
  }

  // =========================================================================
  // SIDE PANEL: OPEN, CLOSE, SWITCH, RENDER
  // =========================================================================
  function buildRegionPills() {
    const order = ["STATE", "4401", "4402", "4403", "4404", "4405", "4406"];
    const shortPill = {
      STATE: "Statewide",
      4401: "Tidewater",
      4402: "E. Piedmont",
      4403: "W. Piedmont",
      4404: "Northern",
      4405: "C. Mountain",
      4406: "SW Mountain",
    };
    regionPillsEl.innerHTML = order
      .map(
        (c) =>
          `<button type="button" class="region-pill${state.selectedRegion === c ? " active" : ""}" data-code="${c}" role="tab" aria-selected="${state.selectedRegion === c}">${shortPill[c]}</button>`
      )
      .join("");

    regionPillsEl.querySelectorAll(".region-pill").forEach((btn) => {
      btn.addEventListener("click", () => openRegionPanel(btn.dataset.code));
    });
  }

  function buildBeeswarmPills() {
    const keys = [
      "tavg_ytd",
      "tavg_winter",
      "tavg_summer",
      "hot85",
      "hot90",
      "hot100",
      "frz32",
      "prcp_ytd",
      "avg_dry_spell",
      "extreme_2in",
    ];
    beeswarmPillsEl.innerHTML = keys
      .map((k) => {
        const m = SERIES_META[k];
        const active = state.panelSeries === k ? ` active ${m.pillTone}` : "";
        return `<button type="button" class="metric-pill${active}" data-series="${k}">${m.label}</button>`;
      })
      .join("");

    beeswarmPillsEl.querySelectorAll(".metric-pill").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.panelSeries = btn.dataset.series;
        if (["prcp_ytd", "avg_dry_spell", "extreme_2in"].includes(state.panelSeries)) {
          state.impactCat = "precip";
        } else {
          state.impactCat = "temp";
        }
        syncImpactToggleUI();
        buildBeeswarmPills();
        renderPanelCharts();
      });
    });
  }

  function syncImpactToggleUI() {
    impactToggleEl.querySelectorAll(".seg-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.cat === state.impactCat);
    });
  }

  function openRegionPanel(code) {
    const wasClosed = state.selectedRegion === null;
    state.selectedRegion = code;
    mapStage.classList.add("panel-open");
    sidePanel.setAttribute("aria-hidden", "false");
    statewideBtn.classList.toggle("is-active", code === "STATE");

    // Highlight selected division on map and re-frame Virginia cleanly to the left of the panel
    geoLayer.setStyle(basePolygonStyle);
    if (code !== "STATE" && divisionLayers[code]) {
      divisionLayers[code].bringToFront();
    }
    if (wasClosed) {
      fitVirginiaToViewport(true, true);
    }

    renderPanelHeaderAndKpis();
    buildRegionPills();
    buildBeeswarmPills();
    syncImpactToggleUI();
    renderPanelCharts();
  }

  function closeRegionPanel() {
    state.selectedRegion = null;
    mapStage.classList.remove("panel-open");
    sidePanel.setAttribute("aria-hidden", "true");
    statewideBtn.classList.remove("is-active");
    geoLayer.setStyle(basePolygonStyle);
    fitVirginiaToViewport(false, true);
  }

  function renderPanelHeaderAndKpis() {
    const reg = DATA.regions[state.selectedRegion];
    const s = reg.stats;

    panelBadgeEl.textContent =
      reg.code === "STATE" ? "Commonwealth of Virginia" : `NOAA Climate Division ${reg.code}`;
    panelTitleEl.textContent = reg.name;

    const kpis = [
      {
        label: "2026 Annual Temp",
        val: `${s.tavg_ytd.val26.toFixed(1)}°F`,
        sub: `${s.tavg_ytd.anom >= 0 ? "+" : ""}${s.tavg_ytd.anom.toFixed(2)}°F (#${s.tavg_ytd.rankHigh} warmest)`,
      },
      {
        label: "Early Winter",
        val: `${s.tavg_winter.anom >= 0 ? "+" : ""}${s.tavg_winter.anom.toFixed(1)}°F`,
        sub: `Dec 1–19 • #${s.tavg_winter.rankHigh} warmest`,
      },
      {
        label: "Days ≥ 90°F",
        val: `${s.hot90.val26.toFixed(1)} days`,
        sub: `≥85°F: ${s.hot85.val26.toFixed(0)} • ≥100°F: ${s.hot100.val26.toFixed(1)} days`,
      },
      {
        label: "Freezing Nights ≤ 32°F",
        val: `${s.frz32.val26.toFixed(1)} nights`,
        sub: `${s.frz32.anom >= 0 ? "+" : ""}${s.frz32.anom.toFixed(1)} nights vs. ${s.frz32.norm.toFixed(1)} norm`,
      },
      {
        label: "Annual Precip YTD",
        val: `${s.prcp_ytd.val26.toFixed(1)}"`,
        sub: `${s.prcp_pct.val26.toFixed(0)}% norm (#${s.prcp_ytd.rankLow} driest)`,
      },
      {
        label: "Avg. Dry Spell (<0.10\")",
        val: `${s.avg_dry_spell.val26.toFixed(1)} days`,
        sub: `${s.avg_dry_spell.anom >= 0 ? "+" : ""}${s.avg_dry_spell.anom.toFixed(1)} days vs. ${s.avg_dry_spell.norm.toFixed(1)} norm`,
      },
    ];

    panelKpiGridEl.innerHTML = kpis
      .map(
        (k) => `<div class="kpi-card">
          <span class="kpi-label">${k.label}</span>
          <span class="kpi-val">${k.val}</span>
          <span class="kpi-sub">${k.sub}</span>
        </div>`
      )
      .join("");
  }

  function renderPanelCharts() {
    if (!state.selectedRegion) return;
    const reg = DATA.regions[state.selectedRegion];
    renderBeeswarm(reg, state.panelSeries);
    renderImpactCards(reg, state.impactCat);
    renderTrendChart(reg, state.panelSeries);
  }

  // =========================================================================
  // INTERACTIVE PURE-SVG BEESWARM PLOT (Optimized for Side Panel)
  // =========================================================================
  function renderBeeswarm(reg, seriesKey) {
    const meta = SERIES_META[seriesKey];
    const stat = reg.stats[seriesKey];
    const vals = reg.series[seriesKey];
    const years = DATA.years;

    beeswarmTitleEl.textContent = `Where 2026 Ranks — ${meta.label}`;

    // Build sortable points with historical rank
    const items = years.map((yr, i) => ({ year: yr, val: vals[i] }));
    const sortedForRank = [...items].sort((a, b) =>
      meta.rankMode === "high" ? b.val - a.val : a.val - b.val
    );
    const rankMap = new Map();
    sortedForRank.forEach((d, idx) => rankMap.set(d.year, idx + 1));

    const minV = Math.min(...vals);
    const maxV = Math.max(...vals);
    const span = Math.max(maxV - minV, 0.5);
    const padMin = minV - span * 0.06;
    const padMax = maxV + span * 0.06;

    // Bin into crisp vertical stacks (exact dot-plot beeswarm)
    const binW = span / meta.binSteps;
    const sortedAsc = [...items].sort((a, b) => a.val - b.val);
    const counts = new Map();
    let maxStack = 1;
    const plotted = sortedAsc.map((d) => {
      const bin = Math.round(d.val / binW) * binW;
      const key = bin.toFixed(4);
      const stack = (counts.get(key) || 0) + 1;
      counts.set(key, stack);
      if (stack > maxStack) maxStack = stack;
      return {
        ...d,
        bin,
        stack,
        rank: rankMap.get(d.year),
      };
    });

    const W = 500;
    const H = 192;
    const mL = 20;
    const mR = 20;
    const mT = 34;
    const mB = 28;
    const plotW = W - mL - mR;
    const plotH = H - mT - mB;

    const xScale = (v) => mL + ((v - padMin) / (padMax - padMin)) * plotW;
    const rDot = Math.min(5.2, Math.max(3.2, (plotH / Math.max(maxStack + 1, 7)) * 0.45));
    const maxStackPx = Math.max(40, plotH - 16);
    const stepY = Math.min(rDot * 2.18, maxStack > 1 ? maxStackPx / (maxStack - 1) : rDot * 2.18);
    const baseY = H - mB;

    const normV = stat.norm;
    const earlyV = stat.early;
    const maxAnom = Math.max(Math.abs(maxV - normV), Math.abs(minV - normV), 0.5);

    function dotFill(d) {
      if (meta.ramp === "tempDiv" || meta.ramp === "prcpDiv") {
        const t = 0.5 + ((d.val - normV) / (2 * maxAnom));
        return sampleRamp(meta.ramp, t);
      }
      return sampleRamp(meta.ramp, (d.val - minV) / span);
    }

    // X-axis ticks (5 clean values)
    const tickCount = 5;
    let ticksSvg = "";
    for (let i = 0; i < tickCount; i++) {
      const tv = minV + (span * i) / (tickCount - 1);
      const tx = xScale(tv);
      ticksSvg += `<text x="${tx.toFixed(1)}" y="${H - 8}" text-anchor="middle" font-size="10" font-weight="600" fill="#5D6D7E">${meta.axisFmt(tv)}</text>`;
    }

    const xEarly = xScale(earlyV);
    const xNorm = xScale(normV);
    const earlyAnchor = xEarly <= xNorm ? "end" : "start";
    const earlyDx = xEarly <= xNorm ? -4 : 4;
    const normAnchor = xNorm >= xEarly ? "start" : "end";
    const normDx = xNorm >= xEarly ? 4 : -4;

    // Build SVG circles (2026 rendered last on top)
    const orderedDots = [
      ...plotted.filter((d) => d.year !== DATA.meta.recordEnd),
      ...plotted.filter((d) => d.year === DATA.meta.recordEnd),
    ];

    const dotsSvg = orderedDots
      .map((d) => {
        const cx = xScale(d.bin);
        const cy = baseY - 6 - (d.stack - 1) * stepY;
        const is26 = d.year === DATA.meta.recordEnd;
        const r = is26 ? rDot + 1.8 : rDot;
        const stroke = is26 ? "#111827" : "#FFFFFF";
        const sw = is26 ? 2.1 : 0.9;
        return `<circle class="bee-dot" data-year="${d.year}" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(1)}" fill="${dotFill(d)}" stroke="${stroke}" stroke-width="${sw}" tabindex="0"/>`;
      })
      .join("");

    // 2026 tag right above 2026 dot
    const d26 = plotted.find((d) => d.year === DATA.meta.recordEnd);
    const x26 = xScale(d26.bin);
    const y26 = baseY - 6 - (d26.stack - 1) * stepY;
    const tagAnchor = x26 > W * 0.72 ? "end" : x26 < W * 0.28 ? "start" : "middle";

    beeswarmHostEl.innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${meta.fullTitle} beeswarm for ${reg.name}">
        <line x1="${mL}" y1="${baseY}" x2="${W - mR}" y2="${baseY}" stroke="#BDC3C7" stroke-width="1.2"/>
        <line x1="${xEarly.toFixed(1)}" y1="${mT + 4}" x2="${xEarly.toFixed(1)}" y2="${baseY}" stroke="#2980B9" stroke-width="1.3" stroke-dasharray="2.5 2.5" opacity="0.8"/>
        <text x="${(xEarly + earlyDx).toFixed(1)}" y="${mT - 2}" text-anchor="${earlyAnchor}" font-size="9" font-weight="700" fill="#2980B9">51–80: ${meta.axisFmt(earlyV)}</text>

        <line x1="${xNorm.toFixed(1)}" y1="${mT - 12}" x2="${xNorm.toFixed(1)}" y2="${baseY}" stroke="#1F2937" stroke-width="1.4" stroke-dasharray="4 3" opacity="0.85"/>
        <text x="${(xNorm + normDx).toFixed(1)}" y="${mT - 15}" text-anchor="${normAnchor}" font-size="9.5" font-weight="800" fill="#1F2937">Normal: ${meta.axisFmt(normV)}</text>

        ${dotsSvg}

        <text x="${x26.toFixed(1)}" y="${Math.max(mT + 8, y26 - rDot - 7).toFixed(1)}" text-anchor="${tagAnchor}" font-size="10" font-weight="800" fill="#111827">2026</text>
        ${ticksSvg}
      </svg>
    `;

    // Helper to update readout banner
    const byYear = new Map(plotted.map((d) => [d.year, d]));
    function showYearReadout(yr) {
      const d = byYear.get(yr);
      if (!d) return;
      const diff = d.val - normV;
      const sign = diff >= 0 ? "+" : "";
      const diffStr =
        meta.unit === "°F"
          ? `${sign}${diff.toFixed(2)}°F`
          : meta.unit === "in"
          ? `${sign}${diff.toFixed(1)}"`
          : `${sign}${diff.toFixed(1)} ${meta.unit}`;
      beeswarmReadoutEl.innerHTML = `
        <span><span class="readout-badge" style="color:${meta.lineColor}">${d.year}</span>: <strong>${meta.fmt(d.val)}</strong> (${diffStr} vs. normal)</span>
        <span class="readout-badge">#${d.rank} ${meta.rankWord}</span>
      `;
    }

    showYearReadout(DATA.meta.recordEnd);

    beeswarmHostEl.querySelectorAll(".bee-dot").forEach((el) => {
      const yr = Number(el.dataset.year);
      const baseR = Number(el.getAttribute("r"));
      el.addEventListener("mouseenter", () => {
        el.setAttribute("r", (baseR + 2.0).toFixed(1));
        el.setAttribute("stroke", "#111827");
        el.setAttribute("stroke-width", "2.1");
        showYearReadout(yr);
      });
      el.addEventListener("mouseleave", () => {
        el.setAttribute("r", baseR.toFixed(1));
        el.setAttribute("stroke", yr === DATA.meta.recordEnd ? "#111827" : "#FFFFFF");
        el.setAttribute("stroke-width", yr === DATA.meta.recordEnd ? "2.1" : "0.9");
        showYearReadout(DATA.meta.recordEnd);
      });
      el.addEventListener("focus", () => showYearReadout(yr));
    });
  }

  // =========================================================================
  // 4 SEPARATED #F4F6F7 IMPACT CARDS (1951–80 vs Normal vs 2026)
  // =========================================================================
  function renderImpactCards(reg, category) {
    const s = reg.stats;
    const cards =
      category === "temp"
        ? [
            {
              title: "Days ≥ 85°F",
              vals: [s.hot85.early, s.hot85.norm, s.hot85.val26],
              fmt: (v) => v.toFixed(1),
              c26: "#F39C12",
              note: `${s.hot85.anom >= 0 ? "+" : ""}${s.hot85.anom.toFixed(1)} days vs. normal`,
            },
            {
              title: "Days ≥ 90°F",
              vals: [s.hot90.early, s.hot90.norm, s.hot90.val26],
              fmt: (v) => v.toFixed(1),
              c26: "#E74C3C",
              note: `${s.hot90.anom >= 0 ? "+" : ""}${s.hot90.anom.toFixed(1)} days vs. normal`,
            },
            {
              title: "Days ≥ 100°F",
              vals: [s.hot100.early, s.hot100.norm, s.hot100.val26],
              fmt: (v) => v.toFixed(2),
              c26: "#922B21",
              note: `Normal: ${s.hot100.norm.toFixed(2)} days`,
            },
            {
              title: "Freezing Nights (≤32°F)",
              vals: [s.frz32.early, s.frz32.norm, s.frz32.val26],
              fmt: (v) => v.toFixed(1),
              c26: "#2980B9",
              note: `Trend: ${s.frz32.trendDec.toFixed(1)} nights/dec`,
            },
          ]
        : [
            {
              title: "Avg. Dry Spell (<0.10\")",
              vals: [s.avg_dry_spell.early, s.avg_dry_spell.norm, s.avg_dry_spell.val26],
              fmt: (v) => v.toFixed(1),
              c26: "#A6611A",
              note: `${s.avg_dry_spell.anom >= 0 ? "+" : ""}${s.avg_dry_spell.anom.toFixed(2)} days vs. normal`,
            },
            {
              title: "Longest Dry Spell (<0.10\")",
              vals: [s.max_dry_spell.early, s.max_dry_spell.norm, s.max_dry_spell.val26],
              fmt: (v) => v.toFixed(1),
              c26: "#6E3B08",
              note: `Normal: ${s.max_dry_spell.norm.toFixed(1)} days`,
            },
            {
              title: "Heavy Rain (≥1.0\")",
              vals: [s.heavy_1in.early, s.heavy_1in.norm, s.heavy_1in.val26],
              fmt: (v) => v.toFixed(1),
              c26: "#018571",
              note: `76-yr: +${s.heavy_1in.trendDec.toFixed(2)} days/dec`,
            },
            {
              title: "Extreme Rain (≥2.0\")",
              vals: [s.extreme_2in.early, s.extreme_2in.norm, s.extreme_2in.val26],
              fmt: (v) => v.toFixed(2),
              c26: "#015B4E",
              note: `76-yr: +${s.extreme_2in.trendDec.toFixed(2)} days/dec`,
            },
          ];

    impactGridEl.innerHTML = cards
      .map((card) => {
        const maxVal = Math.max(...card.vals, 0.05);
        const colors = ["#2980B9", "#95A5A6", card.c26];
        const colsHtml = card.vals
          .map((v, i) => {
            const pct = Math.max(4, Math.round((v / maxVal) * 78));
            const txtColor = i === 1 ? "#1F2937" : colors[i];
            return `<div class="impact-col">
              <span class="impact-val-txt" style="color:${txtColor}">${card.fmt(v)}</span>
              <div class="impact-bar" style="height:${pct}%;background:${colors[i]}"></div>
            </div>`;
          })
          .join("");
        return `<div class="impact-card">
          <h4 class="impact-card-title">${card.title}</h4>
          <div class="impact-bars">${colsHtml}</div>
          <div class="impact-xlabels">
            <span>51–80</span>
            <span>Normal</span>
            <span>2026</span>
          </div>
          <div class="impact-note">${card.note}</div>
        </div>`;
      })
      .join("");
  }

  // =========================================================================
  // INTERACTIVE PURE-SVG 76-YEAR TREND CHART WITH HOVER SCRUB
  // =========================================================================
  function renderTrendChart(reg, seriesKey) {
    const meta = SERIES_META[seriesKey];
    const stat = reg.stats[seriesKey];
    const vals = reg.series[seriesKey];
    const years = DATA.years;

    trendTitleEl.textContent = `76-Year Trend — ${meta.label}`;

    // Compute OLS linear fit directly for crisp trend line
    const n = years.length;
    const meanX = years.reduce((a, b) => a + b, 0) / n;
    const meanY = vals.reduce((a, b) => a + b, 0) / n;
    let num = 0;
    let den = 0;
    for (let i = 0; i < n; i++) {
      const dx = years[i] - meanX;
      num += dx * (vals[i] - meanY);
      den += dx * dx;
    }
    const slope = num / den;
    const intercept = meanY - slope * meanX;
    const yStart = intercept + slope * years[0];
    const yEnd = intercept + slope * years[n - 1];

    const W = 500;
    const H = 158;
    const mL = 38;
    const mR = 16;
    const mT = 14;
    const mB = 24;
    const plotW = W - mL - mR;
    const plotH = H - mT - mB;

    const minV = Math.min(...vals, yStart, yEnd);
    const maxV = Math.max(...vals, yStart, yEnd);
    const pad = Math.max((maxV - minV) * 0.12, 0.3);
    const yLo = Math.min(minV - pad, minV >= 0 ? Math.max(0, minV - pad) : minV - pad);
    const yHi = maxV + pad;

    const xScale = (yr) => mL + ((yr - years[0]) / (years[n - 1] - years[0])) * plotW;
    const yScale = (v) => mT + (1 - (v - yLo) / (yHi - yLo)) * plotH;

    const linePts = years.map((yr, i) => `${xScale(yr).toFixed(1)},${yScale(vals[i]).toFixed(1)}`).join(" ");
    const areaPts = `${xScale(years[0]).toFixed(1)},${(H - mB).toFixed(1)} ${linePts} ${xScale(years[n - 1]).toFixed(1)},${(H - mB).toFixed(1)}`;

    const yTicks = [yLo, (yLo + yHi) / 2, yHi];
    const yGridSvg = yTicks
      .map((yv) => {
        const y = yScale(yv);
        return `<line x1="${mL}" y1="${y.toFixed(1)}" x2="${W - mR}" y2="${y.toFixed(1)}" stroke="#EEF2F5" stroke-width="1"/>
                <text x="${mL - 6}" y="${(y + 3).toFixed(1)}" text-anchor="end" font-size="9.5" font-weight="600" fill="#7F8C8D">${meta.axisFmt(yv)}</text>`;
      })
      .join("");

    const xTicks = [1955, 1970, 1985, 2000, 2015, 2026];
    const xTicksSvg = xTicks
      .map(
        (yr) =>
          `<text x="${xScale(yr).toFixed(1)}" y="${H - 6}" text-anchor="middle" font-size="9.5" font-weight="600" fill="#5D6D7E">${yr}</text>`
      )
      .join("");

    const x26 = xScale(years[n - 1]);
    const y26 = yScale(vals[n - 1]);

    trendHostEl.innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" id="trendSvg" role="img" aria-label="${meta.fullTitle} 1951 to 2026 trend">
        ${yGridSvg}
        <polygon points="${areaPts}" fill="${meta.areaColor}"/>
        <polyline points="${linePts}" fill="none" stroke="${meta.lineColor}" stroke-width="1.8" stroke-linejoin="round"/>
        <line x1="${xScale(years[0]).toFixed(1)}" y1="${yScale(yStart).toFixed(1)}" x2="${xScale(years[n - 1]).toFixed(1)}" y2="${yScale(yEnd).toFixed(1)}" stroke="#1F2937" stroke-width="1.7" stroke-dasharray="4 3"/>
        <line id="scrubLine" x1="${x26.toFixed(1)}" y1="${mT}" x2="${x26.toFixed(1)}" y2="${H - mB}" stroke="#94A3B8" stroke-width="1" stroke-dasharray="2 2" opacity="0"/>
        <circle id="scrubDot" cx="${x26.toFixed(1)}" cy="${y26.toFixed(1)}" r="4.8" fill="${meta.lineColor}" stroke="#111827" stroke-width="1.8"/>
        ${xTicksSvg}
        <rect id="trendHit" x="${mL}" y="${mT}" width="${plotW}" height="${plotH}" fill="transparent" style="cursor:crosshair"/>
      </svg>
    `;

    const pText = stat.p === null ? "" : stat.p < 0.001 ? "p < 0.001" : `p = ${stat.p.toFixed(3)}`;
    const trSign = stat.trendDec >= 0 ? "+" : "";
    const defaultReadout = `
      <span>Trend: <strong style="color:${meta.lineColor}">${trSign}${stat.trendDec.toFixed(2)} ${meta.unit}/dec</strong> ${pText ? `(${pText})` : ""}</span>
      <span>2026: <strong>${meta.fmt(vals[n - 1])}</strong></span>
    `;
    trendReadoutEl.innerHTML = defaultReadout;

    const hit = document.getElementById("trendHit");
    const scrubLine = document.getElementById("scrubLine");
    const scrubDot = document.getElementById("scrubDot");
    const svgEl = document.getElementById("trendSvg");

    hit.addEventListener("mousemove", (ev) => {
      const rect = svgEl.getBoundingClientRect();
      const relX = ((ev.clientX - rect.left) / rect.width) * W;
      const frac = Math.max(0, Math.min(1, (relX - mL) / plotW));
      const idx = Math.round(frac * (n - 1));
      const yr = years[idx];
      const v = vals[idx];
      const px = xScale(yr);
      const py = yScale(v);
      scrubLine.setAttribute("x1", px.toFixed(1));
      scrubLine.setAttribute("x2", px.toFixed(1));
      scrubLine.setAttribute("opacity", "1");
      scrubDot.setAttribute("cx", px.toFixed(1));
      scrubDot.setAttribute("cy", py.toFixed(1));
      const anom = v - stat.norm;
      const sgn = anom >= 0 ? "+" : "";
      const anomStr =
        meta.unit === "°F"
          ? `${sgn}${anom.toFixed(2)}°F`
          : meta.unit === "in"
          ? `${sgn}${anom.toFixed(1)}"`
          : `${sgn}${anom.toFixed(1)} ${meta.unit}`;
      trendReadoutEl.innerHTML = `
        <span><strong style="color:${meta.lineColor}">${yr}</strong>: <strong>${meta.fmt(v)}</strong> (${anomStr} vs. normal)</span>
        <span>Trend: ${trSign}${stat.trendDec.toFixed(2)}/dec</span>
      `;
    });

    hit.addEventListener("mouseleave", () => {
      scrubLine.setAttribute("opacity", "0");
      scrubDot.setAttribute("cx", x26.toFixed(1));
      scrubDot.setAttribute("cy", y26.toFixed(1));
      trendReadoutEl.innerHTML = defaultReadout;
    });
  }

  // =========================================================================
  // CLIENT-SIDE CSV DOWNLOAD (Zero Dependencies)
  // =========================================================================
  function downloadSelectedCsv() {
    if (!state.selectedRegion) return;
    const reg = DATA.regions[state.selectedRegion];
    const cols = [
      "tavg_ytd",
      "tavg_summer",
      "tavg_winter",
      "hot85",
      "hot90",
      "hot100",
      "frz32",
      "prcp_ytd",
      "avg_dry_spell",
      "heavy_1in",
      "extreme_2in",
    ];
    const header = ["year", "region_code", "region_name", ...cols].join(",");
    const rows = DATA.years.map((yr, i) =>
      [yr, reg.code, `"${reg.name}"`, ...cols.map((c) => reg.series[c][i])].join(",")
    );
    const blob = new Blob([[header, ...rows].join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `va_climate_${reg.code.toLowerCase()}_1951_2026.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  // =========================================================================
  // ABOUT US MODAL (VaSCO)
  // =========================================================================
  function openAboutModal() {
    aboutModal.classList.add("open");
    aboutModal.setAttribute("aria-hidden", "false");
    closeAboutBtn.focus();
  }

  function closeAboutModal() {
    aboutModal.classList.remove("open");
    aboutModal.setAttribute("aria-hidden", "true");
  }

  // =========================================================================
  // WIRE EVENTS & INITIALIZE
  // =========================================================================
  indicatorSelect.addEventListener("change", () => {
    state.indicatorKey = indicatorSelect.value;
    const ind = INDICATORS[state.indicatorKey];
    state.panelSeries = ind.panelSeries;
    state.impactCat = ind.impactCat;
    refreshMapIndicator();
    if (state.selectedRegion) {
      buildBeeswarmPills();
      syncImpactToggleUI();
      renderPanelCharts();
    }
  });

  statewideBtn.addEventListener("click", () => {
    if (state.selectedRegion === "STATE") {
      closeRegionPanel();
    } else {
      openRegionPanel("STATE");
    }
  });

  stripOpenBtn.addEventListener("click", () => openRegionPanel("STATE"));
  closePanelBtn.addEventListener("click", closeRegionPanel);
  downloadCsvBtn.addEventListener("click", downloadSelectedCsv);

  impactToggleEl.querySelectorAll(".seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.impactCat = btn.dataset.cat;
      syncImpactToggleUI();
      if (state.selectedRegion) {
        renderImpactCards(DATA.regions[state.selectedRegion], state.impactCat);
      }
    });
  });

  aboutBtn.addEventListener("click", openAboutModal);
  logoTrigger.addEventListener("click", (e) => {
    e.preventDefault();
    openAboutModal();
  });
  closeAboutBtn.addEventListener("click", closeAboutModal);
  closeAboutFooterBtn.addEventListener("click", closeAboutModal);
  aboutModal.addEventListener("click", (e) => {
    if (e.target === aboutModal) closeAboutModal();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (aboutModal.classList.contains("open")) {
        closeAboutModal();
      } else if (state.selectedRegion) {
        closeRegionPanel();
      }
    }
  });

  // Initial Render
  renderStatewideStrip();
  refreshMapIndicator();

  // Optional deep-link (?region=STATE or ?region=4404)
  const initialRegion = params.get("region");
  if (initialRegion && DATA.regions[initialRegion]) {
    openRegionPanel(initialRegion);
  }
})();
