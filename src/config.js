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

    DISPLAY: {
      referenceWidth: 1280,
      referenceHeight: 720,
      minEnvScale: 0.62,
      maxEnvScale: 1.35,
      hudClearanceTop: 76,
      hudClearanceTopMobile: 112,
      hudClearanceBottom: 56,
      hudClearanceBottomCompact: 24,
      sideMargin: 20,
    },

    PALETTE: {
      skyTop: "#071422",
      skyMid: "#16354d",
      skyLow: "#3b657c",
      skyHorizon: "#8ab1be",
      alpenglow: "rgba(232, 186, 168, 0.24)",
      auroraA: "rgba(86, 224, 186, 0.18)",
      auroraB: "rgba(116, 198, 232, 0.13)",
      mountainFar: "#274156",
      mountainFarLit: "#7ca2b8",
      mountainMid: "#1a3042",
      mountainMidLit: "#5c849c",
      cliffLeft: "#11222f",
      cliffRight: "#0e1d29",
      cliffLit: "#3b5b70",
      snowBright: "rgba(236, 246, 252, 0.9)",
      snowMid: "rgba(182, 212, 228, 0.72)",
      snowCap: "rgba(218, 236, 240, 0.32)",
      glacierLight: "#d8f2fa",
      glacierMid: "#7ec2d8",
      glacierDeep: "#2c6d89",
      glacierCrevasse: "#123b54",
      iceTop: "#e6f6fc",
      iceEdge: "#8ecce0",
      iceUnder: "rgba(44, 146, 174, 0.34)",
      waterDeep: "#071826",
      waterMid: "#0e3147",
      waterSurface: "#265c74",
      waterFoam: "rgba(226, 244, 250, 0.62)",
      woodDark: "#1a1816",
      woodMid: "#2e2824",
      woodLight: "#4c423a",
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
      steam: "rgba(226, 242, 248, 0.54)",
      mist: "rgba(196, 224, 236, 0.16)",
    },

    FJORD: {
      waterlineRatio: 0.59,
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
      blowoutLow: 8,
      blowoutHigh: 108,
      blowoutHoldSeconds: 2.5,
      ambientPressureBase: 46,
      tidePressureFactor: 14,     // kPa per meter of tide
      glacierBasePressure: 54,    // baseline glacier head-tank pressure
      glacierMeltFactor: 9,       // kPa modulation from glacier surge/melt
      glacierPeriodSeconds: 26,
      diffScaleMax: 60,           // ±kPa full span on U-tube differential scale
      equalizeBand: 5.0,          // ±kPa around ΔP = 0 counts as balanced
      equalizeRate: 28,           // kPa/s active bleed rate when equalizing
      pumpRate: 44,               // kPa/s when pressing W/Up
      pumpRampSpeed: 10,          // smooth engagement ramp for pump control
      ventRate: 58,               // kPa/s at 100% valve open
      fineStep: 1.0,              // kPa per [-]/[=] key press (0.25 with Shift)
      wheelStep: 2.5,             // kPa per mouse wheel notch
      wheelFineStep: 0.5,         // kPa per wheel notch while holding Shift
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
      maxMist: 22,
      maxSpray: 42,
      maxSnowFar: 65,
      maxSnowNear: 40,
      maxSteam: 85,
      maxBubbles: 42,
    },
  };
})(window);
