/* Virginia 2026 Climate Review — Interactive Dashboard (Vanilla ES6 + Leaflet 1.9.4) */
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

  const IS_TOUCH = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
  const isCompactViewport = () => window.innerWidth <= 760;
  const isTouchUi = () => IS_TOUCH || isCompactViewport();
  const MINUS = "\u2212"; // Typographic minus sign

  // =========================================================================
  // NUMERIC PRECISION, ROUNDING & SIGN HELPERS (Zero Arithmetic Mismatches)
  // =========================================================================
  function roundHalfUp(v, dec) {
    const f = Math.pow(10, dec);
    const s = v < 0 ? -1 : 1;
    const r = (s * Math.round((Math.abs(v) + 1e-12) * f)) / f;
    return Object.is(r, -0) ? 0 : r;
  }

  function fmtNum(v, dec) {
    const r = roundHalfUp(v, dec);
    const absStr = Math.abs(r).toFixed(dec);
    return r < 0 ? `${MINUS}${absStr}` : absStr;
  }

  function fmtSigned(v, dec) {
    const r = roundHalfUp(v, dec);
    const absStr = Math.abs(r).toFixed(dec);
    if (r > 0) return `+${absStr}`;
    if (r < 0) return `${MINUS}${absStr}`;
    return absStr;
  }

  // Compute delta from the exact displayed rounded endpoints so displayed math always reconciles
  function reconciledDelta(val, norm, dec) {
    return roundHalfUp(roundHalfUp(val, dec) - roundHalfUp(norm, dec), dec);
  }

  // Compute clean "nice" round tick numbers across [minVal, maxVal]
  function niceTicks(minVal, maxVal, targetCount) {
    const span = Math.max(maxVal - minVal, 1e-6);
    const rawStep = span / Math.max(targetCount - 1, 1);
    const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
    const norm = rawStep / mag;
    let niceStep;
    if (norm <= 1.2) niceStep = 1 * mag;
    else if (norm <= 2.2) niceStep = 2 * mag;
    else if (norm <= 3.5) niceStep = 2.5 * mag;
    else if (norm <= 6.5) niceStep = 5 * mag;
    else niceStep = 10 * mag;

    const start = Math.ceil((minVal - 1e-9) / niceStep) * niceStep;
    const ticks = [];
    for (let v = start; v <= maxVal + 1e-9; v += niceStep) {
      ticks.push(roundHalfUp(v, 4));
    }
    if (ticks.length < 3) {
      return [roundHalfUp(minVal, 2), roundHalfUp((minVal + maxVal) / 2, 2), roundHalfUp(maxVal, 2)];
    }
    return ticks;
  }

  // Exact competition rank (method="min") matching build_dashboard_data.py
  function buildCompetitionRankMap(items, rankMode) {
    const rankMap = new Map();
    const tieMap = new Map();
    for (const item of items) {
      let better = 0;
      let same = 0;
      for (const other of items) {
        if (rankMode === "high") {
          if (other.val > item.val) better++;
        } else {
          if (other.val < item.val) better++;
        }
        if (other.val === item.val) same++;
      }
      rankMap.set(item.year, better + 1);
      tieMap.set(item.year, same > 1);
    }
    return { rankMap, tieMap };
  }

  // =========================================================================
  // COLOR PALETTES & INTERPOLATION (Colorblind-Safe, WCAG AA Readable)
  // =========================================================================
  const RAMPS = {
    // Starts clearly warm (light amber) so strongly warm 2026 anomalies never appear white
    warmSeq: [
      [0.0, "#FDE4B6"],
      [0.25, "#F8C471"],
      [0.55, "#F39C12"],
      [0.82, "#E74C3C"],
      [1.0, "#922B21"],
    ],
    // Soft pale warm base distinct from #eef2f5 basemap for zero-count cells (Days >= 100°F)
    warmZeroSeq: [
      [0.0, "#FDF2E9"],
      [0.25, "#F8C471"],
      [0.55, "#F39C12"],
      [0.82, "#E74C3C"],
      [1.0, "#922B21"],
    ],
    coolSeq: [
      [0.0, "#D6EAF8"],
      [0.35, "#85C1E9"],
      [0.7, "#2980B9"],
      [1.0, "#154360"],
    ],
    drySeq: [
      [0.0, "#F9E7C4"],
      [0.35, "#DFC27D"],
      [0.7, "#BF812D"],
      [1.0, "#6E3B08"],
    ],
    wetSeq: [
      [0.0, "#D1F2EB"],
      [0.35, "#80CDC1"],
      [0.7, "#018571"],
      [1.0, "#014D41"],
    ],
    prcpDiv: [
      [0.0, "#8C510A"],
      [0.25, "#DFC27D"],
      [0.5, "#CBD5E1"],
      [0.75, "#80CDC1"],
      [1.0, "#01665E"],
    ],
    tempDiv: [
      [0.0, "#154360"],
      [0.25, "#5DADE2"],
      [0.5, "#CBD5E1"],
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

  // Semantic WCAG AA color by anomaly sign (text on #FFFFFF / #F4F6F7, >= 5.5:1)
  function semanticDeltaClass(domainType, anom, invert = false) {
    const eps = 0.005;
    if (domainType === "thermal") {
      const s = invert ? -anom : anom;
      if (s > eps) return { cls: "is-warm", color: "#B91C1C" };
      if (s < -eps) return { cls: "is-cool", color: "#1B4F72" };
      return { cls: "is-neutral", color: "#4B5563" };
    }
    const wetS = invert ? -anom : anom;
    if (wetS < -eps) return { cls: "is-dry", color: "#7C460D" };
    if (wetS > eps) return { cls: "is-wet", color: "#015B4E" };
    return { cls: "is-neutral", color: "#4B5563" };
  }

  // =========================================================================
  // MAP INDICATOR DEFINITIONS (11 Indicators)
  // =========================================================================
  const INDICATORS = {
    tavg_ytd_anom: {
      label: "Annual Temp Anomaly (°F)",
      sub: "Jan 1–Dec 19 vs. 1991–2020 normal · Scale spans VA 2026 range",
      ramp: "warmSeq",
      domain: [1.75, 2.55],
      ticks: ["+1.75°F", "+2.15°F", "+2.55°F"],
      textColor: "#922B21",
      panelSeries: "tavg_ytd",
      impactCat: "temp",
      getValue: (r) => reconciledDelta(r.stats.tavg_ytd.val26, r.stats.tavg_ytd.norm, 2),
      format: (v) => `${fmtSigned(v, 2)}°F`,
      shortFormat: (v) => `${fmtSigned(v, 2)}°F`,
      detail: (r) => {
        const s = r.stats.tavg_ytd;
        return `Mean: ${fmtNum(s.val26, 2)}°F (normal ${fmtNum(s.norm, 2)}°F) · #${s.rankHigh} warmest of ${DATA.meta.nYears}`;
      },
      snapshotSummary: (st) => ({
        val: `${fmtNum(st.tavg_ytd.val26, 1)}°F`,
        lbl: `Annual temp (${fmtSigned(reconciledDelta(st.tavg_ytd.val26, st.tavg_ytd.norm, 2), 2)}°F)`,
      }),
    },
    tavg_winter_anom: {
      label: "Early Winter Anomaly (°F)",
      sub: "Dec 1–19 vs. 1991–2020 normal · Scale spans VA 2026 range",
      ramp: "warmSeq",
      domain: [3.0, 5.8],
      ticks: ["+3.0°F", "+4.4°F", "+5.8°F"],
      textColor: "#922B21",
      panelSeries: "tavg_winter",
      impactCat: "temp",
      getValue: (r) => reconciledDelta(r.stats.tavg_winter.val26, r.stats.tavg_winter.norm, 2),
      format: (v) => `${fmtSigned(v, 2)}°F`,
      shortFormat: (v) => `${fmtSigned(v, 1)}°F`,
      detail: (r) => {
        const s = r.stats.tavg_winter;
        return `Mean: ${fmtNum(s.val26, 1)}°F (normal ${fmtNum(s.norm, 1)}°F) · #${s.rankHigh} warmest`;
      },
      snapshotSummary: (st) => ({
        val: `${fmtNum(st.tavg_winter.val26, 1)}°F`,
        lbl: `Early winter (${fmtSigned(reconciledDelta(st.tavg_winter.val26, st.tavg_winter.norm, 2), 2)}°F)`,
      }),
    },
    tavg_summer_anom: {
      label: "Summer Anomaly (°F)",
      sub: "Jun–Aug vs. 1991–2020 normal · Scale spans VA 2026 range",
      ramp: "warmSeq",
      domain: [0.8, 2.2],
      ticks: ["+0.8°F", "+1.5°F", "+2.2°F"],
      textColor: "#922B21",
      panelSeries: "tavg_summer",
      impactCat: "temp",
      getValue: (r) => reconciledDelta(r.stats.tavg_summer.val26, r.stats.tavg_summer.norm, 2),
      format: (v) => `${fmtSigned(v, 2)}°F`,
      shortFormat: (v) => `${fmtSigned(v, 1)}°F`,
      detail: (r) => {
        const s = r.stats.tavg_summer;
        return `Mean: ${fmtNum(s.val26, 1)}°F (normal ${fmtNum(s.norm, 1)}°F) · #${s.rankHigh} warmest`;
      },
      snapshotSummary: (st) => ({
        val: `${fmtNum(st.tavg_summer.val26, 1)}°F`,
        lbl: `Summer (${fmtSigned(reconciledDelta(st.tavg_summer.val26, st.tavg_summer.norm, 2), 2)}°F)`,
      }),
    },
    tavg_ytd_trend: {
      label: "76-Year Warming Rate (°F/dec)",
      sub: "1951–2026 linear warming trend · Scale spans VA range",
      ramp: "warmSeq",
      domain: [0.3, 0.46],
      ticks: ["+0.30°F/dec", "+0.38°F/dec", "+0.46°F/dec"],
      textColor: "#922B21",
      panelSeries: "tavg_ytd",
      impactCat: "temp",
      getValue: (r) => r.stats.tavg_ytd.trendDec,
      format: (v) => `${fmtSigned(v, 2)}°F/dec`,
      shortFormat: (v) => `${fmtSigned(v, 2)}°F/dec`,
      detail: (r) =>
        `Total warming since 1951: ${fmtSigned(r.stats.tavg_ytd.trendTotal, 1)}°F · Overnight lows: ${fmtSigned(r.stats.tmin_ytd.trendDec, 2)}°F/dec`,
      snapshotSummary: (st) => ({
        val: `${fmtSigned(st.tavg_ytd.trendDec, 2)}°F/dec`,
        lbl: `76-yr trend (${fmtSigned(st.tavg_ytd.trendTotal, 1)}°F total)`,
      }),
    },
    hot85_val: {
      label: "Days ≥ 85°F (2026)",
      sub: "Annual days with high ≥ 85°F (5 km grid avg.)",
      ramp: "warmSeq",
      domain: [25, 115],
      ticks: ["25 days", "70 days", "115 days"],
      textColor: "#922B21",
      panelSeries: "hot85",
      impactCat: "temp",
      getValue: (r) => r.stats.hot85.val26,
      format: (v) => `${fmtNum(v, 1)} days`,
      shortFormat: (v) => `${fmtNum(v, 0)} days`,
      detail: (r) => {
        const s = r.stats.hot85;
        const d = reconciledDelta(s.val26, s.norm, 1);
        return `Normal: ${fmtNum(s.norm, 1)} days (${fmtSigned(d, 1)} days) · Trend: ${fmtSigned(s.trendDec, 2)} days/dec`;
      },
      snapshotSummary: (st) => ({
        val: `${fmtNum(st.hot85.val26, 1)} days`,
        lbl: `Days ≥ 85°F (${fmtSigned(reconciledDelta(st.hot85.val26, st.hot85.norm, 1), 1)} days)`,
      }),
    },
    hot90_val: {
      label: "Days ≥ 90°F (2026)",
      sub: "Annual days with high ≥ 90°F (5 km grid avg.)",
      ramp: "warmSeq",
      domain: [0, 52],
      ticks: ["0 days", "26 days", "52 days"],
      textColor: "#922B21",
      panelSeries: "hot90",
      impactCat: "temp",
      getValue: (r) => r.stats.hot90.val26,
      format: (v) => `${fmtNum(v, 1)} days`,
      shortFormat: (v) => `${fmtNum(v, 0)} days`,
      detail: (r) => {
        const s = r.stats.hot90;
        const d = reconciledDelta(s.val26, s.norm, 1);
        return `Normal: ${fmtNum(s.norm, 1)} days (${fmtSigned(d, 1)} days) · Trend: ${fmtSigned(s.trendDec, 2)} days/dec`;
      },
      snapshotSummary: (st) => ({
        val: `${fmtNum(st.hot90.val26, 1)} days`,
        lbl: `Days ≥ 90°F (${fmtSigned(reconciledDelta(st.hot90.val26, st.hot90.norm, 1), 1)} days)`,
      }),
    },
    hot100_val: {
      label: "Days ≥ 100°F (2026)",
      sub: "Annual days with high ≥ 100°F (5 km grid avg.)",
      ramp: "warmZeroSeq",
      domain: [0, 2.6],
      ticks: ["0.0 days", "1.3 days", "2.6 days"],
      textColor: "#922B21",
      panelSeries: "hot100",
      impactCat: "temp",
      getValue: (r) => r.stats.hot100.val26,
      format: (v) => `${fmtNum(v, 2)} days`,
      shortFormat: (v) => `${fmtNum(v, 1)} days`,
      detail: (r) => {
        const s = r.stats.hot100;
        const d = reconciledDelta(s.val26, s.norm, 2);
        return `Normal: ${fmtNum(s.norm, 2)} days (${fmtSigned(d, 2)} days)`;
      },
      snapshotSummary: (st) => ({
        val: `${fmtNum(st.hot100.val26, 2)} days`,
        lbl: `Days ≥ 100°F (${fmtSigned(reconciledDelta(st.hot100.val26, st.hot100.norm, 2), 2)} days)`,
      }),
    },
    frz32_val: {
      label: "Freezing Nights ≤ 32°F (2026)",
      sub: "Annual nights with low ≤ 32°F (5 km grid avg.)",
      ramp: "coolSeq",
      domain: [45, 95],
      ticks: ["45 nights", "70 nights", "95 nights"],
      textColor: "#1B4F72",
      panelSeries: "frz32",
      impactCat: "temp",
      getValue: (r) => r.stats.frz32.val26,
      format: (v) => `${fmtNum(v, 1)} nights`,
      shortFormat: (v) => `${fmtNum(v, 0)} nights`,
      detail: (r) => {
        const s = r.stats.frz32;
        const d = reconciledDelta(s.val26, s.norm, 1);
        return `Normal: ${fmtNum(s.norm, 1)} nights (${fmtSigned(d, 1)} nights) · Trend: ${fmtSigned(s.trendDec, 2)} nights/dec`;
      },
      snapshotSummary: (st) => ({
        val: `${fmtNum(st.frz32.val26, 1)} nights`,
        lbl: `Freezes (${fmtSigned(reconciledDelta(st.frz32.val26, st.frz32.norm, 1), 1)} nights)`,
      }),
    },
    prcp_pct_val: {
      label: "2026 Precipitation (% of normal)",
      sub: "Jan 1–Dec 19 total relative to 1991–2020 normal",
      ramp: "prcpDiv",
      domain: [75, 125],
      ticks: ["75%", "100%", "125%"],
      textColor: "#6E3B08",
      panelSeries: "prcp_ytd",
      impactCat: "precip",
      getValue: (r) => r.stats.prcp_pct.val26,
      format: (v) => `${fmtNum(v, 1)}%`,
      shortFormat: (v) => `${fmtNum(v, 0)}%`,
      detail: (r) => {
        const s = r.stats.prcp_ytd;
        return `Total: ${fmtNum(s.val26, 1)} in. (normal ${fmtNum(s.norm, 1)} in.) · #${s.rankLow} driest`;
      },
      snapshotSummary: (st) => ({
        val: `${fmtNum(st.prcp_ytd.val26, 1)} in.`,
        lbl: `Precip (${fmtNum(st.prcp_pct.val26, 0)}% of normal)`,
      }),
    },
    avg_dry_spell_val: {
      label: "Avg. Dry Spell (< 0.10 in./day)",
      sub: "Mean consecutive dry days between ≥ 0.10 in. rains",
      ramp: "drySeq",
      domain: [4.5, 6.2],
      ticks: ["4.5 days", "5.4 days", "6.2 days"],
      textColor: "#6E3B08",
      panelSeries: "avg_dry_spell",
      impactCat: "precip",
      getValue: (r) => r.stats.avg_dry_spell.val26,
      format: (v) => `${fmtNum(v, 2)} days`,
      shortFormat: (v) => `${fmtNum(v, 2)} days`,
      detail: (r) => {
        const s = r.stats.avg_dry_spell;
        const d = reconciledDelta(s.val26, s.norm, 2);
        return `Normal: ${fmtNum(s.norm, 2)} days (${fmtSigned(d, 2)} days) · Longest: ${fmtNum(r.stats.max_dry_spell.val26, 1)} days`;
      },
      snapshotSummary: (st) => ({
        val: `${fmtNum(st.avg_dry_spell.val26, 2)} days`,
        lbl: `Avg. dry spell (${fmtSigned(reconciledDelta(st.avg_dry_spell.val26, st.avg_dry_spell.norm, 2), 2)} days)`,
      }),
    },
    extreme_2in_val: {
      label: "Extreme Rain Days ≥ 2.0 in. (2026)",
      sub: "Avg. days with ≥ 2.0 in. rain (5 km grid avg.)",
      ramp: "wetSeq",
      domain: [0.2, 2.0],
      ticks: ["0.2 days", "1.1 days", "2.0 days"],
      textColor: "#015B4E",
      panelSeries: "extreme_2in",
      impactCat: "precip",
      getValue: (r) => r.stats.extreme_2in.val26,
      format: (v) => `${fmtNum(v, 2)} days`,
      shortFormat: (v) => `${fmtNum(v, 2)} days`,
      detail: (r) => {
        const s = r.stats.extreme_2in;
        return `Normal: ${fmtNum(s.norm, 2)} days · Trend: ${fmtSigned(s.trendDec, 2)} days/dec · Max 1-day: ${fmtNum(r.stats.rx1day.val26, 2)} in.`;
      },
      snapshotSummary: (st) => ({
        val: `${fmtNum(st.extreme_2in.val26, 2)} days`,
        lbl: `Rain ≥ 2.0 in. (${fmtSigned(reconciledDelta(st.extreme_2in.val26, st.extreme_2in.norm, 2), 2)} days)`,
      }),
    },
  };

  // =========================================================================
  // SIDE-PANEL SERIES METADATA (Historical Distribution + 76-Year Trend)
  // =========================================================================
  const SERIES_META = {
    tavg_ytd: {
      label: "Annual Temp",
      fullTitle: "Annual Mean Temperature (Jan 1–Dec 19)",
      unit: "°F",
      trendUnit: "°F/dec",
      dec: 2,
      domainType: "thermal",
      invertSign: false,
      fmt: (v) => `${fmtNum(v, 2)}°F`,
      axisFmt: (v) => `${fmtNum(v, 1)}°F`,
      rankMode: "high",
      rankWord: "warmest",
      ramp: "tempDiv",
      pillTone: "is-warm",
      lineColor: "#C0392B",
      binSteps: 18,
    },
    tavg_winter: {
      label: "Early Winter",
      fullTitle: "Early Winter Mean Temperature (Dec 1–19)",
      unit: "°F",
      trendUnit: "°F/dec",
      dec: 1,
      domainType: "thermal",
      invertSign: false,
      fmt: (v) => `${fmtNum(v, 1)}°F`,
      axisFmt: (v) => `${fmtNum(v, 0)}°F`,
      rankMode: "high",
      rankWord: "warmest",
      ramp: "tempDiv",
      pillTone: "is-warm",
      lineColor: "#1F6FA5",
      binSteps: 18,
    },
    tavg_summer: {
      label: "Summer",
      fullTitle: "Summer Mean Temperature (Jun–Aug)",
      unit: "°F",
      trendUnit: "°F/dec",
      dec: 1,
      domainType: "thermal",
      invertSign: false,
      fmt: (v) => `${fmtNum(v, 1)}°F`,
      axisFmt: (v) => `${fmtNum(v, 0)}°F`,
      rankMode: "high",
      rankWord: "warmest",
      ramp: "tempDiv",
      pillTone: "is-warm",
      lineColor: "#9A5B00",
      binSteps: 16,
    },
    hot85: {
      label: "Days ≥ 85°F",
      fullTitle: "Days with High ≥ 85°F",
      unit: "days",
      trendUnit: "days/dec",
      dec: 1,
      domainType: "thermal",
      invertSign: false,
      fmt: (v) => `${fmtNum(v, 1)} days`,
      axisFmt: (v) => `${fmtNum(v, 0)}`,
      rankMode: "high",
      rankWord: "most ≥ 85°F days",
      ramp: "warmSeq",
      pillTone: "is-warm",
      lineColor: "#9A5B00",
      binSteps: 16,
    },
    hot90: {
      label: "Days ≥ 90°F",
      fullTitle: "Days with High ≥ 90°F",
      unit: "days",
      trendUnit: "days/dec",
      dec: 1,
      domainType: "thermal",
      invertSign: false,
      fmt: (v) => `${fmtNum(v, 1)} days`,
      axisFmt: (v) => `${fmtNum(v, 0)}`,
      rankMode: "high",
      rankWord: "most ≥ 90°F days",
      ramp: "warmSeq",
      pillTone: "is-warm",
      lineColor: "#C0392B",
      binSteps: 16,
    },
    hot100: {
      label: "Days ≥ 100°F",
      fullTitle: "Days with High ≥ 100°F",
      unit: "days",
      trendUnit: "days/dec",
      dec: 2,
      domainType: "thermal",
      invertSign: false,
      fmt: (v) => `${fmtNum(v, 2)} days`,
      axisFmt: (v) => `${fmtNum(v, 1)}`,
      rankMode: "high",
      rankWord: "most ≥ 100°F days",
      ramp: "warmZeroSeq",
      pillTone: "is-warm",
      lineColor: "#922B21",
      binSteps: 14,
    },
    frz32: {
      label: "Freezes ≤ 32°F",
      fullTitle: "Freezing Nights (Low ≤ 32°F)",
      unit: "nights",
      trendUnit: "nights/dec",
      dec: 1,
      domainType: "thermal",
      invertSign: true,
      fmt: (v) => `${fmtNum(v, 1)} nights`,
      axisFmt: (v) => `${fmtNum(v, 0)}`,
      rankMode: "low",
      rankWord: "fewest freezes",
      ramp: "coolSeq",
      pillTone: "",
      lineColor: "#1F6FA5",
      binSteps: 16,
    },
    prcp_ytd: {
      label: "Annual Precip",
      fullTitle: "Total Precipitation (Jan 1–Dec 19)",
      unit: "in.",
      trendUnit: "in./dec",
      dec: 1,
      domainType: "moisture",
      invertSign: false,
      fmt: (v) => `${fmtNum(v, 1)} in.`,
      axisFmt: (v) => `${fmtNum(v, 0)} in.`,
      rankMode: "low",
      rankWord: "driest",
      ramp: "prcpDiv",
      pillTone: "is-wet",
      lineColor: "#016F5E",
      binSteps: 18,
    },
    avg_dry_spell: {
      label: "Avg. Dry Spell",
      fullTitle: "Avg. Dry Spell (< 0.10 in./day)",
      unit: "days",
      trendUnit: "days/dec",
      dec: 2,
      domainType: "moisture",
      invertSign: true,
      fmt: (v) => `${fmtNum(v, 2)} days`,
      axisFmt: (v) => `${fmtNum(v, 1)}`,
      rankMode: "high",
      rankWord: "longest avg. spell",
      ramp: "drySeq",
      pillTone: "is-dry",
      lineColor: "#8F4F0E",
      binSteps: 16,
    },
    extreme_2in: {
      label: "Extreme ≥ 2.0 in.",
      fullTitle: "Extreme Precipitation Days (≥ 2.0 in.)",
      unit: "days",
      trendUnit: "days/dec",
      dec: 2,
      domainType: "moisture",
      invertSign: false,
      fmt: (v) => `${fmtNum(v, 2)} days`,
      axisFmt: (v) => `${fmtNum(v, 1)}`,
      rankMode: "high",
      rankWord: "most ≥ 2.0 in. days",
      ramp: "wetSeq",
      pillTone: "is-wet",
      lineColor: "#016F5E",
      binSteps: 15,
    },
  };

  // =========================================================================
  // APPLICATION STATE & DOM REFERENCES
  // =========================================================================
  const state = {
    indicatorKey: "tavg_ytd_anom",
    selectedRegion: null,
    panelSeries: "tavg_ytd",
    impactCat: "temp",
    lastModalTrigger: null,
  };

  const mapStage = document.querySelector(".map-stage");
  const indicatorSelect = document.getElementById("indicatorSelect");
  const statewideBtn = document.getElementById("statewideBtn");
  const stripOpenBtn = document.getElementById("stripOpenBtn");
  const stripMetricsEl = document.getElementById("stripMetrics");
  const stripHeadlineEl = document.getElementById("stripHeadline");
  const stripHintEl = document.getElementById("stripHint");
  const statewideStripEl = document.getElementById("statewideStrip");
  const mapLegendEl = document.getElementById("mapLegend");
  const legendTitleEl = document.getElementById("legendTitle");
  const legendSubEl = document.getElementById("legendSub");
  const legendBarEl = document.getElementById("legendBar");
  const legendTicksEl = document.getElementById("legendTicks");

  const sidePanel = document.getElementById("sidePanel");
  const closePanelBtn = document.getElementById("closePanelBtn");
  const panelBadgeEl = document.getElementById("panelBadge");
  const panelTitleEl = document.getElementById("panelTitle");
  const regionPillsEl = document.getElementById("regionPills");
  const kpiHintEl = document.getElementById("kpiHint");
  const panelKpiGridEl = document.getElementById("panelKpiGrid");
  const beeswarmTitleEl = document.getElementById("beeswarmTitle");
  const beeswarmHintEl = document.getElementById("beeswarmHint");
  const beeswarmPillsEl = document.getElementById("beeswarmPills");
  const beeswarmReadoutEl = document.getElementById("beeswarmReadout");
  const beeswarmHostEl = document.getElementById("beeswarmHost");
  const impactToggleEl = document.getElementById("impactToggle");
  const impactGridEl = document.getElementById("impactGrid");
  const trendTitleEl = document.getElementById("trendTitle");
  const trendHintEl = document.getElementById("trendHint");
  const trendReadoutEl = document.getElementById("trendReadout");
  const trendHostEl = document.getElementById("trendHost");
  const downloadCsvBtn = document.getElementById("downloadCsvBtn");

  const aboutBtn = document.getElementById("aboutBtn");
  const logoTrigger = document.getElementById("logoTrigger");
  const aboutModal = document.getElementById("aboutModal");
  const closeAboutBtn = document.getElementById("closeAboutBtn");
  const closeAboutFooterBtn = document.getElementById("closeAboutFooterBtn");

  // Apply viewport- and pointer-appropriate interaction copy
  function syncInteractionCopy() {
    if (isTouchUi()) {
      stripHintEl.textContent = "Tap any climate division to open regional charts";
      kpiHintEl.textContent = "vs. 1991–2020 normal · Tap card to plot";
      beeswarmHintEl.textContent = "1 dot = 1 year (1951–2026) · Tap any dot";
      trendHintEl.textContent = "Touch chart to inspect years";
    } else {
      stripHintEl.textContent = "Hover any climate division to highlight · Click to open regional charts";
      kpiHintEl.textContent = "vs. 1991–2020 normal · Click card to plot";
      beeswarmHintEl.textContent = "1 dot = 1 year (1951–2026) · Hover any dot";
      trendHintEl.textContent = "Hover chart to inspect years";
    }
  }
  syncInteractionCopy();

  // =========================================================================
  // INITIALIZE LEAFLET MAP (Clean Esri Light Gray Base Only — No Label Clutter)
  // =========================================================================
  const map = L.map("map", {
    center: [37.55, -79.15],
    zoom: 7,
    zoomSnap: 0.25,
    zoomDelta: 0.5,
    minZoom: 5.0,
    maxZoom: 11,
    // Generous eastern Atlantic bound so Virginia centers cleanly left of the 560px drawer
    maxBounds: [
      [31.5, -88.5],
      [43.5, -63.0],
    ],
    maxBoundsViscosity: 0.7,
    zoomControl: true,
    preferCanvas: false,
  });

  // Clean key-free Esri World Light Gray Base (no reference layer bleeding behind polygons)
  L.tileLayer(
    "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}",
    {
      attribution: "Tiles &copy; Esri | Data: NOAA NCEI nClimGrid-Daily",
      maxZoom: 16,
    }
  ).addTo(map);

  // Custom Reset View Control directly beneath Leaflet's + / - zoom buttons
  const ResetViewControl = L.Control.extend({
    options: { position: "topleft" },
    onAdd: function () {
      const container = L.DomUtil.create("div", "leaflet-bar leaflet-control leaflet-control-reset");
      const link = L.DomUtil.create("a", "", container);
      link.href = "#reset-view";
      link.title = "Reset map view to Virginia";
      link.setAttribute("role", "button");
      link.setAttribute("aria-label", "Reset map view to Virginia");
      link.innerHTML =
        '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"></path><polyline points="3 3 3 8 8 8"></polyline></svg>';
      L.DomEvent.disableClickPropagation(container);
      L.DomEvent.on(link, "click", function (ev) {
        L.DomEvent.preventDefault(ev);
        fitVirginiaToViewport(state.selectedRegion !== null, true);
      });
      return container;
    },
  });
  map.addControl(new ResetViewControl());

  // Staggered interior anchors + compact mobile coordinates/labels to prevent collisions at 390px
  const LABEL_ANCHORS = {
    4401: { lat: 37.08, lon: -76.62, text: "Tidewater", mobileLat: 36.84, mobileLon: -76.24, mobileText: "Tidewater" },
    4402: { lat: 37.52, lon: -77.82, text: "Eastern\nPiedmont", mobileLat: 37.68, mobileLon: -77.78, mobileText: "E. Pied." },
    4403: { lat: 37.05, lon: -79.18, text: "Western\nPiedmont", mobileLat: 36.86, mobileLon: -79.42, mobileText: "W. Pied." },
    4404: { lat: 38.78, lon: -78.02, text: "Northern", mobileLat: 38.94, mobileLon: -77.96, mobileText: "Northern" },
    4405: { lat: 38.04, lon: -79.48, text: "Central\nMountain", mobileLat: 38.30, mobileLon: -79.56, mobileText: "C. Mtn" },
    4406: { lat: 36.92, lon: -81.32, text: "SW\nMountain", mobileLat: 36.84, mobileLon: -81.65, mobileText: "SW Mtn" },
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
      fillOpacity: isSelected ? 0.88 : 0.78,
      color: isSelected ? "#111827" : "#475569",
      weight: isSelected ? 3.4 : 1.4,
      opacity: 1,
    };
  }

  function tooltipHtml(code) {
    const reg = DATA.regions[code];
    const ind = INDICATORS[state.indicatorKey];
    const val = ind.getValue(reg);
    const cta = isTouchUi() ? "Tap to inspect division charts →" : "Click to inspect division charts →";
    return `
      <div class="tt-head">
        <span class="tt-name">${reg.name}</span>
        <span class="tt-code">Division ${code}</span>
      </div>
      <div class="tt-value" style="color:${ind.textColor}">${ind.format(val)}</div>
      <div class="tt-detail">${ind.detail(reg)}</div>
      <div class="tt-cta">${cta}</div>
    `;
  }

  function getLabelPos(code, feature) {
    const anchor = LABEL_ANCHORS[code];
    if (anchor) {
      return isCompactViewport() && anchor.mobileLat !== undefined
        ? [anchor.mobileLat, anchor.mobileLon]
        : [anchor.lat, anchor.lon];
    }
    return [feature.properties.label_lat, feature.properties.label_lon];
  }

  function buildLabelHtml(code) {
    const reg = DATA.regions[code];
    const ind = INDICATORS[state.indicatorKey];
    const val = ind.getValue(reg);
    const anchor = LABEL_ANCHORS[code];
    const lbl = anchor
      ? isCompactViewport() && anchor.mobileText
        ? anchor.mobileText
        : anchor.text
      : reg.name;
    return `<div class="div-label-pill">
      <span class="div-label-name">${lbl}</span>
      <span class="div-label-val" style="color:${ind.textColor}">${ind.shortFormat(val)}</span>
    </div>`;
  }

  const geoLayer = L.geoJSON(DATA.climdivGeo, {
    style: basePolygonStyle,
    onEachFeature: (feature, layer) => {
      const code = feature.properties.code;
      divisionLayers[code] = layer;

      layer.bindTooltip(tooltipHtml(code), {
        sticky: true,
        direction: "top",
        offset: [0, -10],
        className: "va-tooltip",
      });

      layer.on({
        mouseover: (e) => {
          const lyr = e.target;
          lyr.setTooltipContent(tooltipHtml(code));
          lyr.setStyle({
            weight: 3.8,
            color: "#111827",
            fillOpacity: 0.92,
          });
          lyr.bringToFront();
        },
        mouseout: (e) => {
          geoLayer.resetStyle(e.target);
          if (state.selectedRegion && divisionLayers[state.selectedRegion]) {
            divisionLayers[state.selectedRegion].bringToFront();
          }
        },
        click: (e) => {
          L.DomEvent.stopPropagation(e);
          openRegionPanel(code, true);
        },
        add: () => {
          // Make climate division polygons keyboard focusable & operable (Enter / Space)
          const el = layer.getElement();
          if (el) {
            el.setAttribute("tabindex", "0");
            el.setAttribute("role", "button");
            el.setAttribute("aria-label", `Inspect ${DATA.regions[code].name} climate division`);
            el.addEventListener("keydown", (ev) => {
              if (ev.key === "Enter" || ev.key === " ") {
                ev.preventDefault();
                openRegionPanel(code, true);
              }
            });
            el.addEventListener("focus", () => {
              layer.setStyle({ weight: 3.8, color: "#111827", fillOpacity: 0.92 });
              layer.bringToFront();
            });
            el.addEventListener("blur", () => {
              geoLayer.resetStyle(layer);
              if (state.selectedRegion && divisionLayers[state.selectedRegion]) {
                divisionLayers[state.selectedRegion].bringToFront();
              }
            });
          }
        },
      });

      const marker = L.marker(getLabelPos(code, feature), {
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

  // Viewport-aware map framing (desktop 1440x900, tablet 768x1024, mobile 390x844)
  const vaBounds = geoLayer.getBounds();

  function fitVirginiaToViewport(panelIsOpen, animate = false) {
    map.invalidateSize(false);
    const vw = window.innerWidth;
    const stripRect = statewideStripEl.getBoundingClientRect();
    const legendRect = mapLegendEl.getBoundingClientRect();

    if (vw <= 760) {
      // Mobile: compact legend at top, statewide snapshot at bottom
      const topPad = Math.max(58, Math.round(legendRect.height) + 20);
      const bottomPad = panelIsOpen ? 32 : Math.max(190, Math.round(stripRect.height) + 38);
      map.fitBounds(vaBounds, {
        paddingTopLeft: [14, topPad],
        paddingBottomRight: [14, bottomPad],
        animate,
        duration: 0.3,
      });
    } else if (panelIsOpen) {
      // Desktop / tablet with right drawer open (snapshot card auto-hidden)
      const panelW = Math.round(sidePanel.getBoundingClientRect().width) || Math.min(560, Math.round(vw * 0.4));
      const bottomPad = Math.max(132, Math.round(legendRect.height) + 46);
      map.fitBounds(vaBounds, {
        paddingTopLeft: [20, 22],
        paddingBottomRight: [panelW + 22, bottomPad],
        animate,
        duration: 0.35,
      });
    } else if (vw <= 1040) {
      // Tablet overview (e.g., 768x1024): clear space above 2x2 snapshot card & legend
      const bottomPad = Math.max(210, Math.round(stripRect.height) + 46);
      map.fitBounds(vaBounds, {
        paddingTopLeft: [24, 28],
        paddingBottomRight: [24, bottomPad],
        animate,
        duration: 0.35,
      });
    } else {
      // Wide desktop overview
      const bottomPad = Math.max(150, Math.round(stripRect.height) + 32);
      map.fitBounds(vaBounds, {
        paddingTopLeft: [42, 32],
        paddingBottomRight: [42, bottomPad],
        animate,
        duration: 0.35,
      });
    }
  }

  // P0 FIX: Close open tooltips & refresh tooltip HTML for all 6 divisions on indicator switch
  function refreshMapIndicator() {
    const ind = INDICATORS[state.indicatorKey];
    geoLayer.setStyle(basePolygonStyle);

    Object.entries(divisionLayers).forEach(([code, layer]) => {
      layer.closeTooltip();
      layer.setTooltipContent(tooltipHtml(code));
    });

    Object.keys(labelMarkers).forEach((code) => {
      const anchor = LABEL_ANCHORS[code];
      if (anchor) {
        labelMarkers[code].setLatLng(
          isCompactViewport() && anchor.mobileLat !== undefined
            ? [anchor.mobileLat, anchor.mobileLon]
            : [anchor.lat, anchor.lon]
        );
      }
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

    // Update legend
    legendTitleEl.textContent = ind.label;
    legendSubEl.textContent = ind.sub;
    legendBarEl.style.background = rampGradientCss(ind.ramp);
    legendTicksEl.innerHTML = ind.ticks.map((t) => `<span>${t}</span>`).join("");

    // Keep Statewide Snapshot card synced with active map indicator
    renderStatewideStrip();
  }

  // =========================================================================
  // FLOATING STATEWIDE SNAPSHOT STRIP (Aligned Precision + Dynamic 4th Tile)
  // =========================================================================
  function renderStatewideStrip() {
    const st = DATA.regions.STATE.stats;
    const tAnom = reconciledDelta(st.tavg_ytd.val26, st.tavg_ytd.norm, 2);
    stripHeadlineEl.textContent = `#${st.tavg_ytd.rankHigh} Warmest Year Since ${DATA.meta.recordStart} (${fmtSigned(tAnom, 2)}°F)`;

    const hot90Delta = reconciledDelta(st.hot90.val26, st.hot90.norm, 1);
    const frzDelta = reconciledDelta(st.frz32.val26, st.frz32.norm, 1);

    // Core 3 tiles (Temp, Precip, Hot Days) + dynamic 4th tile reflecting active map indicator
    const coreKeys = new Set(["tavg_ytd_anom", "prcp_pct_val", "hot90_val"]);
    const ind = INDICATORS[state.indicatorKey];
    const fourthTile =
      !coreKeys.has(state.indicatorKey) && ind.snapshotSummary
        ? ind.snapshotSummary(st)
        : {
            val: `${fmtNum(st.frz32.val26, 1)} nights`,
            lbl: `Freezes (${fmtSigned(frzDelta, 1)} nights)`,
          };

    const tiles = [
      {
        val: `${fmtNum(st.tavg_ytd.val26, 1)}°F`,
        lbl: `Annual mean (#${st.tavg_ytd.rankHigh})`,
      },
      {
        val: `${fmtNum(st.prcp_ytd.val26, 1)} in.`,
        lbl: `Precip (${fmtNum(st.prcp_pct.val26, 0)}% of normal)`,
      },
      {
        val: `${fmtNum(st.hot90.val26, 1)} days`,
        lbl: `Days ≥ 90°F (${fmtSigned(hot90Delta, 1)} days)`,
      },
      fourthTile,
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
  // SIDE PANEL: OPEN, CLOSE, SWITCH, ARIA & FOCUS
  // =========================================================================
  function syncPanelA11y() {
    const isOpen = state.selectedRegion !== null;
    const isMobile = window.innerWidth <= 760;
    sidePanel.setAttribute("aria-hidden", isOpen ? "false" : "true");
    if (isMobile) {
      sidePanel.setAttribute("role", "dialog");
      sidePanel.setAttribute("aria-modal", isOpen ? "true" : "false");
    } else {
      sidePanel.setAttribute("role", "region");
      sidePanel.removeAttribute("aria-modal");
    }
    statewideBtn.setAttribute("aria-expanded", state.selectedRegion === "STATE" ? "true" : "false");
  }

  function buildRegionPills() {
    const order = ["STATE", "4401", "4402", "4403", "4404", "4405", "4406"];
    const shortPill = {
      STATE: "Statewide",
      4401: "Tidewater",
      4402: "E. Piedmont",
      4403: "W. Piedmont",
      4404: "Northern",
      4405: "Central Mtn",
      4406: "SW Mtn",
    };
    regionPillsEl.innerHTML = order
      .map(
        (c) =>
          `<button type="button" class="region-pill${state.selectedRegion === c ? " active" : ""}" data-code="${c}" role="tab" aria-selected="${state.selectedRegion === c}" title="${DATA.regions[c].name}">${shortPill[c]}</button>`
      )
      .join("");

    regionPillsEl.querySelectorAll(".region-pill").forEach((btn) => {
      btn.addEventListener("click", () => openRegionPanel(btn.dataset.code, false));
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
        return `<button type="button" class="metric-pill${active}" data-series="${k}" role="tab" aria-selected="${state.panelSeries === k}">${m.label}</button>`;
      })
      .join("");

    beeswarmPillsEl.querySelectorAll(".metric-pill").forEach((btn) => {
      btn.addEventListener("click", () => selectPanelSeries(btn.dataset.series));
    });
  }

  function selectPanelSeries(seriesKey) {
    state.panelSeries = seriesKey;
    state.impactCat = ["prcp_ytd", "avg_dry_spell", "extreme_2in"].includes(seriesKey) ? "precip" : "temp";
    syncImpactToggleUI();
    renderPanelHeaderAndKpis();
    buildBeeswarmPills();
    renderPanelCharts();
  }

  function syncImpactToggleUI() {
    impactToggleEl.querySelectorAll(".seg-btn").forEach((b) => {
      const isAct = b.dataset.cat === state.impactCat;
      b.classList.toggle("active", isAct);
      b.setAttribute("aria-selected", isAct ? "true" : "false");
    });
  }

  function updateCsvButtonLabel() {
    if (!state.selectedRegion) return;
    const reg = DATA.regions[state.selectedRegion];
    const shortName = reg.code === "STATE" ? "Statewide" : reg.name;
    downloadCsvBtn.textContent = `↓ Download ${shortName} CSV (1951–2026)`;
    downloadCsvBtn.classList.remove("is-confirmed");
  }

  function openRegionPanel(code, syncToMapIndicator = false) {
    const wasClosed = state.selectedRegion === null;
    state.selectedRegion = code;

    if (syncToMapIndicator || wasClosed) {
      const ind = INDICATORS[state.indicatorKey];
      state.panelSeries = ind.panelSeries;
      state.impactCat = ind.impactCat;
    }

    mapStage.classList.add("panel-open");
    statewideBtn.classList.toggle("is-active", code === "STATE");
    syncPanelA11y();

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
    updateCsvButtonLabel();
    renderPanelCharts();

    if (wasClosed && window.innerWidth <= 760) {
      closePanelBtn.focus();
    }
  }

  function closeRegionPanel() {
    const wasStatewide = state.selectedRegion === "STATE";
    state.selectedRegion = null;
    mapStage.classList.remove("panel-open");
    statewideBtn.classList.remove("is-active");
    syncPanelA11y();
    geoLayer.setStyle(basePolygonStyle);
    fitVirginiaToViewport(false, true);
    if (wasStatewide) {
      statewideBtn.focus();
    }
  }

  // =========================================================================
  // TOPLINE KPI GRID (3x2) — Standardized Semantics + Clickable + Restrained Deltas
  // =========================================================================
  function renderPanelHeaderAndKpis() {
    const reg = DATA.regions[state.selectedRegion];
    const s = reg.stats;

    panelBadgeEl.textContent =
      reg.code === "STATE" ? "Commonwealth of Virginia" : `NOAA Climate Division ${reg.code}`;
    panelTitleEl.textContent = reg.name;

    const ytdAnom = reconciledDelta(s.tavg_ytd.val26, s.tavg_ytd.norm, 2);
    const winAnom = reconciledDelta(s.tavg_winter.val26, s.tavg_winter.norm, 2);
    const hot90Anom = reconciledDelta(s.hot90.val26, s.hot90.norm, 1);
    const frzAnom = reconciledDelta(s.frz32.val26, s.frz32.norm, 1);
    const prcpAnom = reconciledDelta(s.prcp_ytd.val26, s.prcp_ytd.norm, 1);
    const dryAnom = reconciledDelta(s.avg_dry_spell.val26, s.avg_dry_spell.norm, 2);

    const kpis = [
      {
        series: "tavg_ytd",
        label: "Annual Temp",
        val: `${fmtNum(s.tavg_ytd.val26, 1)}°F`,
        deltaTxt: `${fmtSigned(ytdAnom, 2)}°F`,
        deltaTone: semanticDeltaClass("thermal", ytdAnom, false).cls,
        subRest: ` · #${s.tavg_ytd.rankHigh} warmest`,
      },
      {
        series: "tavg_winter",
        label: "Early Winter (Dec 1–19)",
        val: `${fmtNum(s.tavg_winter.val26, 1)}°F`,
        deltaTxt: `${fmtSigned(winAnom, 2)}°F`,
        deltaTone: semanticDeltaClass("thermal", winAnom, false).cls,
        subRest: ` · #${s.tavg_winter.rankHigh} warmest`,
      },
      {
        series: "hot90",
        label: "Days ≥ 90°F",
        val: `${fmtNum(s.hot90.val26, 1)} days`,
        deltaTxt: `${fmtSigned(hot90Anom, 1)} days`,
        deltaTone: semanticDeltaClass("thermal", hot90Anom, false).cls,
        subRest: ` vs. ${fmtNum(s.hot90.norm, 1)} normal`,
      },
      {
        series: "frz32",
        label: "Freezing Nights ≤ 32°F",
        val: `${fmtNum(s.frz32.val26, 1)} nights`,
        deltaTxt: `${fmtSigned(frzAnom, 1)} nights`,
        deltaTone: semanticDeltaClass("thermal", frzAnom, true).cls,
        subRest: ` vs. ${fmtNum(s.frz32.norm, 1)} normal`,
      },
      {
        series: "prcp_ytd",
        label: "Annual Precip YTD",
        val: `${fmtNum(s.prcp_ytd.val26, 1)} in.`,
        deltaTxt: `${fmtSigned(prcpAnom, 1)} in.`,
        deltaTone: semanticDeltaClass("moisture", prcpAnom, false).cls,
        subRest: ` · #${s.prcp_ytd.rankLow} driest`,
      },
      {
        series: "avg_dry_spell",
        label: "Avg. Dry Spell (< 0.10 in.)",
        val: `${fmtNum(s.avg_dry_spell.val26, 2)} days`,
        deltaTxt: `${fmtSigned(dryAnom, 2)} days`,
        deltaTone: semanticDeltaClass("moisture", dryAnom, true).cls,
        subRest: ` vs. ${fmtNum(s.avg_dry_spell.norm, 2)} normal`,
      },
    ];

    panelKpiGridEl.innerHTML = kpis
      .map((k) => {
        const sel = state.panelSeries === k.series ? " is-selected" : "";
        return `<button type="button" class="kpi-card${sel}" data-series="${k.series}" title="Plot ${k.label} in Historical Context">
          <span class="kpi-label">${k.label}</span>
          <span class="kpi-val">${k.val}</span>
          <span class="kpi-sub"><span class="kpi-delta ${k.deltaTone}">${k.deltaTxt}</span>${k.subRest}</span>
        </button>`;
      })
      .join("");

    panelKpiGridEl.querySelectorAll(".kpi-card").forEach((card) => {
      card.addEventListener("click", () => selectPanelSeries(card.dataset.series));
    });
  }

  function renderPanelCharts() {
    if (!state.selectedRegion) return;
    const reg = DATA.regions[state.selectedRegion];
    renderBeeswarm(reg, state.panelSeries);
    renderImpactCards(reg, state.impactCat);
    renderTrendChart(reg, state.panelSeries);
  }

  // =========================================================================
  // INTERACTIVE PURE-SVG HISTORICAL DISTRIBUTION (BINNED DOT PLOT / BEESWARM)
  // =========================================================================
  function renderBeeswarm(reg, seriesKey) {
    const meta = SERIES_META[seriesKey];
    const stat = reg.stats[seriesKey];
    const vals = reg.series[seriesKey];
    const years = DATA.years;

    beeswarmTitleEl.textContent = `Where 2026 Ranks — ${meta.label}`;

    const items = years.map((yr, i) => ({ year: yr, val: vals[i] }));
    const { rankMap, tieMap } = buildCompetitionRankMap(items, meta.rankMode);

    const minV = Math.min(...vals);
    const maxV = Math.max(...vals);
    const span = Math.max(maxV - minV, 0.5);
    const padMin = minV - span * 0.07;
    const padMax = maxV + span * 0.07;

    // Bin into crisp vertical dot stacks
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
        tied: tieMap.get(d.year),
      };
    });

    const W = 500;
    const H = 198;
    const mL = 22;
    const mR = 22;
    const mT = 36;
    const mB = 28;
    const plotW = W - mL - mR;
    const plotH = H - mT - mB;

    const xScale = (v) => mL + ((v - padMin) / (padMax - padMin)) * plotW;
    const rDot = Math.min(5.2, Math.max(3.3, (plotH / Math.max(maxStack + 1, 7)) * 0.44));
    const maxStackPx = Math.max(40, plotH - 18);
    const stepY = Math.min(rDot * 2.18, maxStack > 1 ? maxStackPx / (maxStack - 1) : rDot * 2.18);
    const baseY = H - mB;

    const normV = stat.norm;
    const earlyV = stat.early;
    const maxAnom = Math.max(Math.abs(maxV - normV), Math.abs(minV - normV), 0.5);

    function dotFill(d) {
      if (meta.ramp === "tempDiv" || meta.ramp === "prcpDiv") {
        const t = 0.5 + (d.val - normV) / (2 * maxAnom);
        return sampleRamp(meta.ramp, t);
      }
      return sampleRamp(meta.ramp, (d.val - minV) / span);
    }

    // Nice round X-axis ticks
    const xTicks = niceTicks(minV, maxV, 5);
    const ticksSvg = xTicks
      .map((tv) => {
        const tx = xScale(tv);
        return `<text x="${tx.toFixed(1)}" y="${H - 8}" text-anchor="middle" font-size="11" font-weight="600" fill="#52606D">${meta.axisFmt(tv)}</text>`;
      })
      .join("");

    const xEarly = xScale(earlyV);
    const xNorm = xScale(normV);
    const earlyAnchor = xEarly <= xNorm ? "end" : "start";
    const earlyDx = xEarly <= xNorm ? -5 : 5;
    const normAnchor = xNorm >= xEarly ? "start" : "end";
    const normDx = xNorm >= xEarly ? 5 : -5;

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
        // Subtle charcoal stroke ensures near-normal light dots remain clearly legible against white
        const stroke = is26 ? "#111827" : "rgba(31, 41, 55, 0.24)";
        const sw = is26 ? 2.1 : 0.85;
        return `<circle class="bee-dot" data-year="${d.year}" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(1)}" fill="${dotFill(d)}" stroke="${stroke}" stroke-width="${sw}" tabindex="0" role="button" aria-label="${d.year}: ${meta.fmt(d.val)}, rank ${d.rank} ${meta.rankWord}"/>`;
      })
      .join("");

    const d26 = plotted.find((d) => d.year === DATA.meta.recordEnd);
    const x26 = xScale(d26.bin);
    const y26 = baseY - 6 - (d26.stack - 1) * stepY;
    const tagAnchor = x26 > W * 0.72 ? "end" : x26 < W * 0.28 ? "start" : "middle";

    beeswarmHostEl.innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${meta.fullTitle} 1951 to 2026 distribution for ${reg.name}">
        <line x1="${mL}" y1="${baseY}" x2="${W - mR}" y2="${baseY}" stroke="#BDC3C7" stroke-width="1.2"/>
        <line x1="${xEarly.toFixed(1)}" y1="${mT + 4}" x2="${xEarly.toFixed(1)}" y2="${baseY}" stroke="#1B4F72" stroke-width="1.3" stroke-dasharray="2.5 2.5" opacity="0.85"/>
        <text x="${(xEarly + earlyDx).toFixed(1)}" y="${mT - 2}" text-anchor="${earlyAnchor}" font-size="10" font-weight="700" fill="#1B4F72">51–80: ${meta.axisFmt(earlyV)}</text>

        <line x1="${xNorm.toFixed(1)}" y1="${mT - 13}" x2="${xNorm.toFixed(1)}" y2="${baseY}" stroke="#1F2937" stroke-width="1.4" stroke-dasharray="4 3" opacity="0.9"/>
        <text x="${(xNorm + normDx).toFixed(1)}" y="${mT - 16}" text-anchor="${normAnchor}" font-size="10.5" font-weight="800" fill="#1F2937">Normal: ${meta.axisFmt(normV)}</text>

        ${dotsSvg}

        <text x="${x26.toFixed(1)}" y="${Math.max(mT + 9, y26 - rDot - 7).toFixed(1)}" text-anchor="${tagAnchor}" font-size="10.5" font-weight="800" fill="#111827">2026</text>
        ${ticksSvg}
      </svg>
    `;

    const byYear = new Map(plotted.map((d) => [d.year, d]));
    function showYearReadout(yr) {
      const d = byYear.get(yr);
      if (!d) return;
      const diff = reconciledDelta(d.val, normV, meta.dec);
      const tone = semanticDeltaClass(meta.domainType, diff, meta.invertSign);
      const diffStr =
        meta.unit === "°F"
          ? `${fmtSigned(diff, meta.dec)}°F`
          : meta.unit === "in."
          ? `${fmtSigned(diff, meta.dec)} in.`
          : `${fmtSigned(diff, meta.dec)} ${meta.unit}`;
      const rkPrefix = d.tied ? "T-#" : "#";
      beeswarmReadoutEl.innerHTML = `
        <span><span class="readout-badge" style="color:${tone.color}">${d.year}</span>: <strong>${meta.fmt(d.val)}</strong> (<span style="color:${tone.color};font-weight:700">${diffStr}</span> vs. normal)</span>
        <span class="readout-badge">${rkPrefix}${d.rank} ${meta.rankWord}</span>
      `;
    }

    showYearReadout(DATA.meta.recordEnd);

    beeswarmHostEl.querySelectorAll(".bee-dot").forEach((el) => {
      const yr = Number(el.dataset.year);
      const baseR = Number(el.getAttribute("r"));
      const highlight = () => {
        el.setAttribute("r", (baseR + 2.0).toFixed(1));
        el.setAttribute("stroke", "#111827");
        el.setAttribute("stroke-width", "2.1");
        showYearReadout(yr);
      };
      const reset = () => {
        el.setAttribute("r", baseR.toFixed(1));
        el.setAttribute("stroke", yr === DATA.meta.recordEnd ? "#111827" : "rgba(31, 41, 55, 0.24)");
        el.setAttribute("stroke-width", yr === DATA.meta.recordEnd ? "2.1" : "0.85");
        showYearReadout(DATA.meta.recordEnd);
      };
      el.addEventListener("mouseenter", highlight);
      el.addEventListener("mouseleave", reset);
      el.addEventListener("focus", highlight);
      el.addEventListener("blur", reset);
      el.addEventListener("click", highlight);
    });
  }

  // =========================================================================
  // 4 SEPARATED IMPACT CARDS (Neutral Slate Baselines + Semantic 2026 Bar)
  // =========================================================================
  function renderImpactCards(reg, category) {
    const s = reg.stats;
    const cards =
      category === "temp"
        ? [
            {
              title: "Days ≥ 85°F",
              vals: [s.hot85.early, s.hot85.norm, s.hot85.val26],
              dec: 1,
              unit: "days",
              bar26: "#F39C12",
              txt26: "#9A5B00", // WCAG AA >= 5.2:1 on #F4F6F7
              note: `${fmtSigned(reconciledDelta(s.hot85.val26, s.hot85.norm, 1), 1)} days vs. normal`,
            },
            {
              title: "Days ≥ 90°F",
              vals: [s.hot90.early, s.hot90.norm, s.hot90.val26],
              dec: 1,
              unit: "days",
              bar26: "#E74C3C",
              txt26: "#B91C1C",
              note: `${fmtSigned(reconciledDelta(s.hot90.val26, s.hot90.norm, 1), 1)} days vs. normal`,
            },
            {
              title: "Days ≥ 100°F",
              vals: [s.hot100.early, s.hot100.norm, s.hot100.val26],
              dec: 2,
              unit: "days",
              bar26: "#922B21",
              txt26: "#922B21",
              note: `${fmtSigned(reconciledDelta(s.hot100.val26, s.hot100.norm, 2), 2)} days vs. normal`,
            },
            {
              title: "Freezing Nights ≤ 32°F",
              vals: [s.frz32.early, s.frz32.norm, s.frz32.val26],
              dec: 1,
              unit: "nights",
              bar26: "#1F6FA5",
              txt26: "#1B4F72",
              note: `${fmtSigned(reconciledDelta(s.frz32.val26, s.frz32.norm, 1), 1)} nights vs. normal`,
            },
          ]
        : [
            {
              title: "Avg. Dry Spell (< 0.10 in.)",
              vals: [s.avg_dry_spell.early, s.avg_dry_spell.norm, s.avg_dry_spell.val26],
              dec: 2,
              unit: "days",
              bar26: "#A6611A",
              txt26: "#7C460D",
              note: `${fmtSigned(reconciledDelta(s.avg_dry_spell.val26, s.avg_dry_spell.norm, 2), 2)} days vs. normal`,
            },
            {
              title: "Longest Dry Spell (< 0.10 in.)",
              vals: [s.max_dry_spell.early, s.max_dry_spell.norm, s.max_dry_spell.val26],
              dec: 1,
              unit: "days",
              bar26: "#6E3B08",
              txt26: "#6E3B08",
              note: `${fmtSigned(reconciledDelta(s.max_dry_spell.val26, s.max_dry_spell.norm, 1), 1)} days vs. normal`,
            },
            {
              title: "Heavy Rain ≥ 1.0 in.",
              vals: [s.heavy_1in.early, s.heavy_1in.norm, s.heavy_1in.val26],
              dec: 1,
              unit: "days",
              bar26: "#018571",
              txt26: "#015B4E",
              note: `${fmtSigned(reconciledDelta(s.heavy_1in.val26, s.heavy_1in.norm, 1), 1)} days vs. normal`,
            },
            {
              title: "Extreme Rain ≥ 2.0 in.",
              vals: [s.extreme_2in.early, s.extreme_2in.norm, s.extreme_2in.val26],
              dec: 2,
              unit: "days",
              bar26: "#015B4E",
              txt26: "#015B4E",
              note: `${fmtSigned(reconciledDelta(s.extreme_2in.val26, s.extreme_2in.norm, 2), 2)} days vs. normal`,
            },
          ];

    impactGridEl.innerHTML = cards
      .map((card) => {
        const maxVal = Math.max(...card.vals, 0.05);
        // Two distinct neutral slates for historical baselines; saturated semantic accent exclusively for 2026
        const barColors = ["#CBD5E1", "#94A3B8", card.bar26];
        const txtColors = ["#475569", "#1F2937", card.txt26];
        const colsHtml = card.vals
          .map((v, i) => {
            const pct = Math.max(4, Math.round((v / maxVal) * 78));
            return `<div class="impact-col">
              <span class="impact-val-txt" style="color:${txtColors[i]}">${fmtNum(v, card.dec)}</span>
              <div class="impact-bar" style="height:${pct}%;background:${barColors[i]}"></div>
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
  // INTERACTIVE PURE-SVG 76-YEAR TREND CHART
  // (No Truncated-Baseline Area Fill · Normal Reference Line · n.s. Cue)
  // =========================================================================
  function renderTrendChart(reg, seriesKey) {
    const meta = SERIES_META[seriesKey];
    const stat = reg.stats[seriesKey];
    const vals = reg.series[seriesKey];
    const years = DATA.years;

    trendTitleEl.textContent = `76-Year Trend — ${meta.label}`;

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
    const normV = stat.norm;

    const W = 500;
    const H = 166;
    const mL = 44;
    const mR = 46;
    const mT = 14;
    const mB = 26;
    const plotW = W - mL - mR;
    const plotH = H - mT - mB;

    const rawMin = Math.min(...vals, yStart, yEnd, normV);
    const rawMax = Math.max(...vals, yStart, yEnd, normV);
    const pad = Math.max((rawMax - rawMin) * 0.1, 0.25);
    const yLo = rawMin >= 0 ? Math.max(0, rawMin - pad) : rawMin - pad;
    const yHi = rawMax + pad;

    const yTicks = niceTicks(yLo, yHi, 4);
    const domLo = Math.min(yLo, yTicks[0]);
    const domHi = Math.max(yHi, yTicks[yTicks.length - 1]);

    const xScale = (yr) => mL + ((yr - years[0]) / (years[n - 1] - years[0])) * plotW;
    const yScale = (v) => mT + (1 - (v - domLo) / (domHi - domLo)) * plotH;

    const linePts = years.map((yr, i) => `${xScale(yr).toFixed(1)},${yScale(vals[i]).toFixed(1)}`).join(" ");
    const yNormPx = yScale(normV);

    // Anomaly-anchored polygon closed cleanly against the Normal baseline (never truncated Y-bottom!)
    const anomPolyPts = `${xScale(years[0]).toFixed(1)},${yNormPx.toFixed(1)} ${linePts} ${xScale(years[n - 1]).toFixed(1)},${yNormPx.toFixed(1)}`;
    const aboveFill = meta.domainType === "moisture"
      ? (meta.invertSign ? "rgba(166, 97, 26, 0.16)" : "rgba(1, 133, 113, 0.16)")
      : (meta.invertSign ? "rgba(31, 111, 165, 0.14)" : "rgba(231, 76, 60, 0.15)");
    const belowFill = meta.domainType === "moisture"
      ? (meta.invertSign ? "rgba(1, 133, 113, 0.14)" : "rgba(166, 97, 26, 0.16)")
      : (meta.invertSign ? "rgba(231, 76, 60, 0.15)" : "rgba(31, 111, 165, 0.14)");

    const yGridSvg = yTicks
      .map((yv) => {
        const y = yScale(yv);
        return `<line x1="${mL}" y1="${y.toFixed(1)}" x2="${W - mR}" y2="${y.toFixed(1)}" stroke="#EEF2F5" stroke-width="1"/>
                <text x="${mL - 7}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" font-size="10.5" font-weight="600" fill="#52606D">${meta.axisFmt(yv)}</text>`;
      })
      .join("");

    const xTicks = [1955, 1970, 1985, 2000, 2015, 2026];
    const xTicksSvg = xTicks
      .map(
        (yr) =>
          `<text x="${xScale(yr).toFixed(1)}" y="${H - 7}" text-anchor="middle" font-size="10.5" font-weight="600" fill="#52606D">${yr}</text>`
      )
      .join("");

    const isSig = stat.p !== null && stat.p < 0.05;
    const trendStroke = isSig ? "#1F2937" : "#64748B";
    const trendDash = isSig ? "5 3" : "2 3";
    const trendWidth = isSig ? "1.8" : "1.5";
    const trendOpacity = isSig ? "0.92" : "0.75";

    const x26 = xScale(years[n - 1]);
    const y26 = yScale(vals[n - 1]);
    const tone26 = semanticDeltaClass(meta.domainType, vals[n - 1] - normV, meta.invertSign);

    trendHostEl.innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" id="trendSvg" role="img" aria-label="${meta.fullTitle} 1951 to 2026 trend">
        <defs>
          <clipPath id="clipAboveNorm"><rect x="${mL}" y="${mT}" width="${plotW}" height="${Math.max(0, yNormPx - mT).toFixed(1)}"/></clipPath>
          <clipPath id="clipBelowNorm"><rect x="${mL}" y="${yNormPx.toFixed(1)}" width="${plotW}" height="${Math.max(0, H - mB - yNormPx).toFixed(1)}"/></clipPath>
        </defs>
        ${yGridSvg}
        <polygon points="${anomPolyPts}" fill="${aboveFill}" clip-path="url(#clipAboveNorm)"/>
        <polygon points="${anomPolyPts}" fill="${belowFill}" clip-path="url(#clipBelowNorm)"/>
        <line x1="${mL}" y1="${yNormPx.toFixed(1)}" x2="${W - mR}" y2="${yNormPx.toFixed(1)}" stroke="#64748B" stroke-width="1.15" stroke-dasharray="3 3" opacity="0.8"/>
        <text x="${W - mR + 5}" y="${(yNormPx + 3.5).toFixed(1)}" text-anchor="start" font-size="9.5" font-weight="700" fill="#52606D">Normal</text>
        <polyline points="${linePts}" fill="none" stroke="${meta.lineColor}" stroke-width="1.85" stroke-linejoin="round"/>
        <line x1="${xScale(years[0]).toFixed(1)}" y1="${yScale(yStart).toFixed(1)}" x2="${xScale(years[n - 1]).toFixed(1)}" y2="${yScale(yEnd).toFixed(1)}" stroke="${trendStroke}" stroke-width="${trendWidth}" stroke-dasharray="${trendDash}" opacity="${trendOpacity}"/>
        <line id="scrubLine" x1="${x26.toFixed(1)}" y1="${mT}" x2="${x26.toFixed(1)}" y2="${H - mB}" stroke="#64748B" stroke-width="1" stroke-dasharray="2 2" opacity="0"/>
        <circle id="scrubDot" cx="${x26.toFixed(1)}" cy="${y26.toFixed(1)}" r="4.8" fill="${tone26.color}" stroke="#111827" stroke-width="1.8"/>
        ${xTicksSvg}
        <rect id="trendHit" x="${mL}" y="${mT}" width="${plotW}" height="${plotH}" fill="transparent" style="cursor:crosshair"/>
      </svg>
    `;

    const pText =
      stat.p === null
        ? ""
        : stat.p < 0.001
        ? "p < 0.001"
        : isSig
        ? `p = ${stat.p.toFixed(3)}`
        : `p = ${stat.p.toFixed(3)}, n.s.`;
    const trendTone = isSig
      ? semanticDeltaClass(meta.domainType, stat.trendDec, meta.invertSign).color
      : "#52606D";
    const fmtTrendVal = (v) =>
      meta.trendUnit.startsWith("°")
        ? `${fmtSigned(v, 2)}${meta.trendUnit}`
        : `${fmtSigned(v, 2)} ${meta.trendUnit}`;
    const trendSummaryHtml = `Trend: <strong style="color:${trendTone}">${fmtTrendVal(stat.trendDec)}</strong>${pText ? ` (${pText})` : ""}`;

    const defaultReadout = `
      <span>${trendSummaryHtml}</span>
      <span>2026: <strong style="color:${tone26.color}">${meta.fmt(vals[n - 1])}</strong></span>
    `;
    trendReadoutEl.innerHTML = defaultReadout;

    const hit = document.getElementById("trendHit");
    const scrubLine = document.getElementById("scrubLine");
    const scrubDot = document.getElementById("scrubDot");
    const svgEl = document.getElementById("trendSvg");

    function scrubAtClientX(clientX) {
      const rect = svgEl.getBoundingClientRect();
      const relX = ((clientX - rect.left) / rect.width) * W;
      const frac = Math.max(0, Math.min(1, (relX - mL) / plotW));
      const idx = Math.round(frac * (n - 1));
      const yr = years[idx];
      const v = vals[idx];
      const px = xScale(yr);
      const py = yScale(v);
      const anom = reconciledDelta(v, normV, meta.dec);
      const tone = semanticDeltaClass(meta.domainType, anom, meta.invertSign);

      scrubLine.setAttribute("x1", px.toFixed(1));
      scrubLine.setAttribute("x2", px.toFixed(1));
      scrubLine.setAttribute("opacity", "1");
      scrubDot.setAttribute("cx", px.toFixed(1));
      scrubDot.setAttribute("cy", py.toFixed(1));
      scrubDot.setAttribute("fill", tone.color);

      const anomStr =
        meta.unit === "°F"
          ? `${fmtSigned(anom, meta.dec)}°F`
          : meta.unit === "in."
          ? `${fmtSigned(anom, meta.dec)} in.`
          : `${fmtSigned(anom, meta.dec)} ${meta.unit}`;

      trendReadoutEl.innerHTML = `
        <span><strong style="color:${tone.color}">${yr}</strong>: <strong>${meta.fmt(v)}</strong> (<span style="color:${tone.color};font-weight:700">${anomStr}</span> vs. normal)</span>
        <span>${fmtTrendVal(stat.trendDec)}${!isSig && stat.p !== null ? " (n.s.)" : ""}</span>
      `;
    }

    hit.addEventListener("mousemove", (ev) => scrubAtClientX(ev.clientX));
    hit.addEventListener(
      "touchstart",
      (ev) => {
        if (ev.touches && ev.touches[0]) scrubAtClientX(ev.touches[0].clientX);
      },
      { passive: true }
    );
    hit.addEventListener(
      "touchmove",
      (ev) => {
        if (ev.touches && ev.touches[0]) scrubAtClientX(ev.touches[0].clientX);
      },
      { passive: true }
    );
    hit.addEventListener("mouseleave", () => {
      scrubLine.setAttribute("opacity", "0");
      scrubDot.setAttribute("cx", x26.toFixed(1));
      scrubDot.setAttribute("cy", y26.toFixed(1));
      scrubDot.setAttribute("fill", tone26.color);
      trendReadoutEl.innerHTML = defaultReadout;
    });
  }

  // =========================================================================
  // CLIENT-SIDE CSV DOWNLOAD WITH REGION-SPECIFIC LABEL & FEEDBACK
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

    const prevText = downloadCsvBtn.textContent;
    downloadCsvBtn.textContent = "✓ CSV Downloaded";
    downloadCsvBtn.classList.add("is-confirmed");
    window.setTimeout(() => {
      downloadCsvBtn.textContent = prevText;
      downloadCsvBtn.classList.remove("is-confirmed");
    }, 1800);
  }

  // =========================================================================
  // ABOUT US MODAL WITH ACCESSIBLE FOCUS TRAP
  // =========================================================================
  function getFocusableInModal() {
    return Array.from(
      aboutModal.querySelectorAll('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])')
    );
  }

  function openAboutModal(triggerEl) {
    state.lastModalTrigger = triggerEl || document.activeElement;
    aboutModal.classList.add("open");
    aboutModal.setAttribute("aria-hidden", "false");
    closeAboutBtn.focus();
  }

  function closeAboutModal() {
    aboutModal.classList.remove("open");
    aboutModal.setAttribute("aria-hidden", "true");
    if (state.lastModalTrigger && typeof state.lastModalTrigger.focus === "function") {
      state.lastModalTrigger.focus();
    }
  }

  aboutModal.addEventListener("keydown", (e) => {
    if (e.key !== "Tab" || !aboutModal.classList.contains("open")) return;
    const focusables = getFocusableInModal();
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  });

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
      renderPanelHeaderAndKpis();
      buildBeeswarmPills();
      syncImpactToggleUI();
      renderPanelCharts();
    }
  });

  statewideBtn.addEventListener("click", () => {
    if (state.selectedRegion === "STATE") {
      closeRegionPanel();
    } else {
      openRegionPanel("STATE", true);
    }
  });

  stripOpenBtn.addEventListener("click", () => openRegionPanel("STATE", true));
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

  aboutBtn.addEventListener("click", () => openAboutModal(aboutBtn));

  // Logo click resets dashboard cleanly to Virginia overview
  logoTrigger.addEventListener("click", (e) => {
    e.preventDefault();
    if (state.selectedRegion) {
      closeRegionPanel();
    } else {
      fitVirginiaToViewport(false, true);
    }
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

  // Debounced resize handler so Tablet/Mobile/Desktop map bounds, pills & copy stay synced
  let resizeTimer = null;
  let lastCompactFlag = isCompactViewport();
  window.addEventListener("resize", () => {
    syncPanelA11y();
    syncInteractionCopy();
    const nowCompact = isCompactViewport();
    if (nowCompact !== lastCompactFlag) {
      lastCompactFlag = nowCompact;
      refreshMapIndicator();
    }
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      fitVirginiaToViewport(state.selectedRegion !== null, false);
    }, 120);
  });

  // Initial Render
  refreshMapIndicator();
  // Defer initial fitBounds one animation frame so floating cards have measured heights
  window.requestAnimationFrame(() => {
    fitVirginiaToViewport(false, false);
  });

  // Optional deep-link (?region=STATE or ?region=4404)
  const initialRegion = params.get("region");
  if (initialRegion && DATA.regions[initialRegion]) {
    openRegionPanel(initialRegion, true);
  }
})();
