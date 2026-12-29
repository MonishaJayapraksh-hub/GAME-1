/**
 * Central configuration and tuning constants for Fjord Manometer.
 * All modules attach to the window.FjordManometer namespace so the project
 * runs cleanly both over HTTP and directly via file://.
 */
(function (root) {
  const FM = (root.FjordManometer = root.FjordManometer || {});

  FM.CONFIG = {
    FIXED_DT: 1 / 60,
    MAX_FRAME_DT: 0.05,
    MAX_DPR: 2,

    PALETTE: {
      skyTop: "#0c1b26",
      skyMid: "#1e3d4c",
      skyHorizon: "#4e7077",
      auroraA: "rgba(92, 214, 179, 0.14)",
      auroraB: "rgba(122, 189, 214, 0.09)",
      mountainFar: "#243b47",
      mountainMid: "#1a2f39",
      cliffLeft: "#122129",
      cliffRight: "#0f1c24",
      snowCap: "rgba(218, 236, 240, 0.28)",
      waterDeep: "#0a1e28",
      waterMid: "#123442",
      waterSurface: "#265363",
      waterFoam: "rgba(217, 238, 242, 0.55)",
      woodDark: "#1d1a16",
      woodMid: "#342a21",
      woodLight: "#4c3d30",
      brassLight: "#f0ca7d",
      brassMid: "#c99742",
      brassDark: "#6a4c1d",
      ironPlate: "#1b2830",
      ironEdge: "#3a505d",
      glassTint: "rgba(178, 224, 232, 0.16)",
      liquidSafe: "#46c2a5",
      liquidWarn: "#e6a947",
      liquidDanger: "#e05a4d",
      liquidDeep: "#145764",
      creamDial: "#ede3cc",
      dialInk: "#1d2226",
      safeZone: "#48b99a",
      warnZone: "#e2a23f",
      dangerZone: "#d95649",
      lighthouseGlow: "rgba(255, 238, 184, 0.28)",
      steam: "rgba(220, 236, 240, 0.5)",
      mist: "rgba(182, 206, 214, 0.14)",
    },

    FJORD: {
      waterlineRatio: 0.62,
      baseTideAmplitude: 1.4,     // meters
      tidePeriodSeconds: 18,
      surgeIntervalMin: 7,
      surgeIntervalMax: 13,
      surgeStrengthMax: 2.2,
      waveCount: 3,
      lighthousePeriodSeconds: 8,
    },

    MANOMETER: {
      minPressure: 0,
      maxPressure: 120,           // kPa
      targetPressure: 52,         // ideal center of green band
      safeBandLow: 38,
      safeBandHigh: 68,
      warnBandLow: 22,
      warnBandHigh: 90,
      ambientPressureBase: 46,
      tidePressureFactor: 14,     // kPa per meter of tide
      pumpRate: 44,               // kPa/s when pressing W/Up
      ventRate: 58,               // kPa/s at 100% valve open
      naturalDecay: 0.35,         // subtle passive drift toward fjord baseline
      intakeDampMin: 0.25,
      intakeDampMax: 1.0,
      needleStiffness: 120,
      needleDamping: 14,
      columnStiffness: 65,
      columnDamping: 9,
      stabilityDrainRate: 14,     // % per second in danger zone
      stabilityRecoverRate: 6,    // % per second in safe zone
    },

    PARTICLES: {
      maxMist: 18,
      maxSpray: 55,
      maxSteam: 85,
      maxBubbles: 26,
    },
  };
})(window);
