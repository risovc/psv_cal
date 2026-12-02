/**
 * PSVCalc Pro — Core Engineering Calculation Engine
 * Standards Implemented:
 *   - API 521 (8th Ed.): Pressure-Relieving and Depressuring Systems (Overpressure & Relief Load Scenarios)
 *   - API 520 Part I (10th Ed.): Sizing and Selection of Pressure-Relieving Devices
 *   - API 520 Part II (7th Ed.): Installation of Pressure-Relieving Devices (Inlet 3% Rule, Backpressure, Reaction Force)
 *   - API 526 (7th Ed.): Flanged Steel Pressure-Relief Valves (Standard Orifice Letters D to T)
 *
 * Internal canonical calculation units:
 *   - Mass flow: kg/h (and lb/hr where API USC equations are explicitly displayed alongside SI)
 *   - Pressure (gauge): barg, (absolute): bara, kPaa, psia
 *   - Temperature: °C, K, °F, °R
 *   - Area: mm² and in²
 *   - Density: kg/m³
 *   - Viscosity: cP (mPa·s)
 *   - Latent Heat: kJ/kg
 */

const PSVEngine = (() => {
  const APP_VERSION = '2.5.0';
  const APP_RELEASE_DATE = '2026-12-02';
  const ENGINEERING_DISCLAIMER =
    'PRELIMINARY ENGINEERING SIZING ONLY — PSVCalc Pro is intended for preliminary sizing, screening, and independent cross-checking. Always verify results against current published editions of API 520, API 521, API 526, API 610, ASME BPVC, and IEC 60534, and confirm final valve selection with vendor-certified capacities and actual orifice areas. Final design responsibility rests with the Engineer of Record.';

  const VERSION_CHANGELOG = [
    {
      version: '2.5.0',
      date: '2026-12-02',
      highlights: [
        'Fixed API 521 §4.4.13.2.7 gas-filled vessel fire constant (0.1406 USC / 0.2772 SI; removed 1.97× constant mismatch) and enforced the mandatory F\' >= 0.01 (USC) / 182 (SI) floor.',
        'Split superimposed backpressure into Variable (P_bs,var) and Constant (P_bs,const): conventional PSV backpressure limits now evaluate built-up + variable superimposed only, with live CDTP = P_set - P_bs,const calculation.',
        'Upgraded Tube Rupture (1F) with flashing two-phase liquid (Leung omega), editable Cd (0.60–1.00), LP liquid-full displacement check, and API 521 §4.4.14 high-dP dynamic surge warning.',
        'Upgraded Column Unbalanced Heat (1J) with net stream enthalpy, live stripping steam, air-cooler natural-convection residual duty %, and Single-Fan Failure upset; upgraded Abnormal Heat (1G) with direct Clean-Exchanger / Wide-Open Valve duty basis.',
        'Upgraded Supercritical Fire (1I) with exposed-area pool-fire heat input and API 521 F\' cross-check, added wetted-fire < 115 kJ/kg (50 Btu/lb) near-critical warning, and expanded live Validation Benchmarks to 11/11.'
      ]
    },
    {
      version: '2.4.1',
      date: '2026-11-30',
      highlights: [
        'Added ?v=2.4.1 cache-busting version query strings to all local CSS/JS assets and explicit /tools/*.js revalidation headers so deploys never pair new HTML with cached scripts.',
        'Halted Pressure Ladder, Axial Hydraulic Profile, and Kb chart rendering on invalid sizing inputs (eliminating non-numeric SVG attribute console warnings).',
        'Completed full USC unit parity across the Step 1 P&ID boundary panel (psig, lb/hr, MMBTU/hr) and Step 1 scenario calculation traces (including 1A wetted fire ft², BTU/hr, BTU/lb, ft).'
      ]
    },
    {
      version: '2.4.0',
      date: '2026-11-30',
      highlights: [
        'Strict physical input validation (zero silent clamping; rejects blank/negative flow, k <= 1, T1 <= absolute zero, P_set <= 0, and P2 >= P1 cleanly with zero stale-state freezes).',
        'Added 3% ASME Section I boiler overpressure and custom overpressure % entry, editable Kd with Vendor-Rated Actual Area mode, and Liquid Volumetric Flow (m3/h or GPM) + SG input mode.',
        'Added operating-vs-set pressure warnings (P_op >= P_set and >90% simmer check), steam >3,200 psia critical-point validity warning, full Step 1 USC input parity, and USC-native Step 2 equation trace.',
        'Replaced unofficial third-party standard links with official publisher catalogs, added engineering disclaimers and version stamps across all datasheets/PDF/Excel exports, added P&ID AI privacy notice + explicit consent gate, and added live 10-case benchmark Validation table.'
      ]
    },
    {
      version: '2.3.0',
      date: '2026-11-26',
      highlights: [
        'Promoted Control Valve Sizing Workbench (IEC 60534-2-1/-8-3/-8-4 & ISA-20) to top-level navigation with CED M04-034 baseline upgrades (14 sizes 0.5"–12", ASME B16.34 P-T class engine, ANSI/FCI 70-2 leakage & actuator advisor, segmental gain, vena contracta & ISA P&ID visuals).'
      ]
    },
    {
      version: '2.2.0',
      date: '2026-11-24',
      highlights: [
        'Separated ASME B36.10M STD/XS from Sch 40/80, upgraded fire partial-head wetted geometry, added critical/subcritical gas tube rupture, API 520 Table 9 steam Ksh interpolation, and separated recoverable inlet static head from the 3% chatter rule.'
      ]
    }
  ];

  // =========================================================================
  // 1. REFERENCE TABLES: API 526 ORIFICES, PIPE SCHEDULES, FLUID PRESETS
  // =========================================================================

  const API_526_ORIFICES = [
    { letter: 'D', areaIn2: 0.110, areaMm2: 71.0,  inletOutFlange: '1" x 2"',     dOrificeMm: 9.51  },
    { letter: 'E', areaIn2: 0.196, areaMm2: 126.5, inletOutFlange: '1" x 2"',     dOrificeMm: 12.70 },
    { letter: 'F', areaIn2: 0.307, areaMm2: 198.1, inletOutFlange: '1.5" x 2"',   dOrificeMm: 15.88 },
    { letter: 'G', areaIn2: 0.503, areaMm2: 324.5, inletOutFlange: '1.5" x 3"',   dOrificeMm: 20.32 },
    { letter: 'H', areaIn2: 0.785, areaMm2: 506.5, inletOutFlange: '2" x 3"',     dOrificeMm: 25.40 },
    { letter: 'J', areaIn2: 1.287, areaMm2: 830.3, inletOutFlange: '3" x 4"',     dOrificeMm: 32.54 },
    { letter: 'K', areaIn2: 1.838, areaMm2: 1185.8,inletOutFlange: '3" x 4"',     dOrificeMm: 38.86 },
    { letter: 'L', areaIn2: 2.853, areaMm2: 1840.6,inletOutFlange: '4" x 6"',     dOrificeMm: 48.41 },
    { letter: 'M', areaIn2: 3.600, areaMm2: 2322.6,inletOutFlange: '4" x 6"',     dOrificeMm: 54.38 },
    { letter: 'N', areaIn2: 4.340, areaMm2: 2800.0,inletOutFlange: '4" x 6"',     dOrificeMm: 59.72 },
    { letter: 'P', areaIn2: 6.380, areaMm2: 4116.1,inletOutFlange: '4" x 6"',     dOrificeMm: 72.39 },
    { letter: 'Q', areaIn2: 11.05, areaMm2: 7129.0,inletOutFlange: '6" x 8"',     dOrificeMm: 95.28 },
    { letter: 'R', areaIn2: 16.00, areaMm2: 10322.6,inletOutFlange: '6" x 10"',   dOrificeMm: 114.68},
    { letter: 'T', areaIn2: 26.00, areaMm2: 16774.2,inletOutFlange: '8" x 10"',   dOrificeMm: 146.15}
  ];

  // ASME B36.10M (STD, Sch 40, XS, Sch 80, Sch 160) & ASME B36.19M (Sch 10S)
  // Built from exact nominal OD & wall thickness (in) so ID = OD - 2*t is verified for every NPS.
  // Note: STD === Sch 40 only for NPS <= 10"; XS === Sch 80 only for NPS <= 8".
  const PIPE_SCHEDULE_KEYS = ['Sch 10S', 'STD', 'Sch 40', 'XS', 'Sch 80', 'Sch 160'];
  const PIPE_SCHEDULE_ALIASES = {
    'Sch 40 (Std)': 'Sch 40',
    'Sch 40 (STD)': 'Sch 40',
    'Std': 'STD',
    'Standard': 'STD',
    'Sch 80 (XS)': 'Sch 80',
    'Sch 80 (Xs)': 'Sch 80',
    'Extra Strong': 'XS',
    '10S': 'Sch 10S',
    '40': 'Sch 40',
    '80': 'Sch 80',
    '160': 'Sch 160'
  };
  function normalizePipeSchedule(scheduleName) {
    if (!scheduleName) return 'Sch 40';
    const raw = String(scheduleName).trim();
    if (PIPE_SCHEDULE_KEYS.includes(raw)) return raw;
    if (PIPE_SCHEDULE_ALIASES[raw]) return PIPE_SCHEDULE_ALIASES[raw];
    const ci = PIPE_SCHEDULE_KEYS.find(k => k.toLowerCase() === raw.toLowerCase());
    return ci || 'Sch 40';
  }

  // Exact ASME B36.10M / B36.19M source table: [nps, dn, odIn, { schedule: wallIn }]
  const PIPE_SCHEDULES = [
    ['1"',   25,  1.315, { 'Sch 10S': 0.109, 'STD': 0.133, 'Sch 40': 0.133, 'XS': 0.179, 'Sch 80': 0.179, 'Sch 160': 0.250 }],
    ['1.5"', 40,  1.900, { 'Sch 10S': 0.109, 'STD': 0.145, 'Sch 40': 0.145, 'XS': 0.200, 'Sch 80': 0.200, 'Sch 160': 0.281 }],
    ['2"',   50,  2.375, { 'Sch 10S': 0.109, 'STD': 0.154, 'Sch 40': 0.154, 'XS': 0.218, 'Sch 80': 0.218, 'Sch 160': 0.344 }],
    ['3"',   80,  3.500, { 'Sch 10S': 0.120, 'STD': 0.216, 'Sch 40': 0.216, 'XS': 0.300, 'Sch 80': 0.300, 'Sch 160': 0.438 }],
    ['4"',   100, 4.500, { 'Sch 10S': 0.120, 'STD': 0.237, 'Sch 40': 0.237, 'XS': 0.337, 'Sch 80': 0.337, 'Sch 160': 0.531 }],
    ['6"',   150, 6.625, { 'Sch 10S': 0.134, 'STD': 0.280, 'Sch 40': 0.280, 'XS': 0.432, 'Sch 80': 0.432, 'Sch 160': 0.719 }],
    ['8"',   200, 8.625, { 'Sch 10S': 0.148, 'STD': 0.322, 'Sch 40': 0.322, 'XS': 0.500, 'Sch 80': 0.500, 'Sch 160': 0.906 }],
    ['10"',  250, 10.750,{ 'Sch 10S': 0.165, 'STD': 0.365, 'Sch 40': 0.365, 'XS': 0.500, 'Sch 80': 0.594, 'Sch 160': 1.125 }],
    ['12"',  300, 12.750,{ 'Sch 10S': 0.180, 'STD': 0.375, 'Sch 40': 0.406, 'XS': 0.500, 'Sch 80': 0.688, 'Sch 160': 1.312 }],
    ['14"',  350, 14.000,{ 'Sch 10S': 0.188, 'STD': 0.375, 'Sch 40': 0.438, 'XS': 0.500, 'Sch 80': 0.750, 'Sch 160': 1.406 }],
    ['16"',  400, 16.000,{ 'Sch 10S': 0.188, 'STD': 0.375, 'Sch 40': 0.500, 'XS': 0.500, 'Sch 80': 0.844, 'Sch 160': 1.594 }],
    ['18"',  450, 18.000,{ 'Sch 10S': 0.188, 'STD': 0.375, 'Sch 40': 0.562, 'XS': 0.500, 'Sch 80': 0.938, 'Sch 160': 1.781 }],
    ['20"',  500, 20.000,{ 'Sch 10S': 0.218, 'STD': 0.375, 'Sch 40': 0.594, 'XS': 0.500, 'Sch 80': 1.031, 'Sch 160': 1.969 }],
    ['24"',  600, 24.000,{ 'Sch 10S': 0.250, 'STD': 0.375, 'Sch 40': 0.688, 'XS': 0.500, 'Sch 80': 1.219, 'Sch 160': 2.344 }]
  ].map(([nps, dn, odIn, wallIn]) => {
    const round2 = (v) => Math.round(v * 100) / 100;
    const odMm = round2(odIn * 25.4);
    const wallMm = {};
    const idMm = {};
    for (const sch of PIPE_SCHEDULE_KEYS) {
      const tIn = wallIn[sch];
      wallMm[sch] = round2(tIn * 25.4);
      idMm[sch] = round2((odIn - 2 * tIn) * 25.4);
    }
    return { nps, dn, odIn, odMm, wallMm, idMm };
  });

  function getPipeIdMm(pipeObj, scheduleName) {
    const p = pipeObj || PIPE_SCHEDULES[4];
    const sch = normalizePipeSchedule(scheduleName);
    return p.idMm[sch] || p.idMm['Sch 40'];
  }

  // Standard Fittings Resistance Coefficients (K-factors) for Line Sizing
  const FITTING_K_FACTORS = {
    entranceSharp:   { label: 'Pipe Entrance (Sharp-Edged / Vessel Nozzle)', k: 0.50 },
    entranceRounded: { label: 'Pipe Entrance (Rounded / Contoured Nozzle)',  k: 0.25 },
    elbow90LR:       { label: '90° Long Radius Elbow (R/D = 1.5)',           k: 0.30 },
    elbow45:         { label: '45° Standard Elbow',                          k: 0.20 },
    teeRun:          { label: 'Tee — Flow Through Run',                      k: 0.20 },
    teeBranch:       { label: 'Tee — Flow Through Branch',                   k: 0.80 },
    gateValveOpen:   { label: 'Full-Port Gate / Ball Valve (CSO/LO)',        k: 0.15 },
    reducerConcentric:{label: 'Concentric Swage / Reducer',                  k: 0.15 },
    ruptureDisc:     { label: 'Upstream Rupture Disc Device',                k: 1.50 }
  };

  // Fluid Property Presets (HYSYS Reference Values)
  const FLUID_PRESETS = {
    sweetNatGas: {
      name: 'Sweet Natural Gas (C1 Rich)',
      phase: 'gas',
      mw: 18.2, k: 1.27, z: 0.91, viscCp: 0.014,
      rhoLiq: 420, latentHeat: 480, cpLiq: 2.5, alphaV: 0.0018
    },
    acidGasAGRU: {
      name: 'AGRU Acid Gas (H2S / CO2 Mix)',
      phase: 'gas',
      mw: 38.5, k: 1.29, z: 0.88, viscCp: 0.015,
      rhoLiq: 780, latentHeat: 390, cpLiq: 2.1, alphaV: 0.0014
    },
    propylene: {
      name: 'Polymer-Grade Propylene (C3=)',
      phase: 'gas',
      mw: 42.08, k: 1.15, z: 0.82, viscCp: 0.011,
      rhoLiq: 514, latentHeat: 338, cpLiq: 2.45, alphaV: 0.0021
    },
    propaneLPG: {
      name: 'Propane / LPG',
      phase: 'gas',
      mw: 44.10, k: 1.13, z: 0.83, viscCp: 0.010,
      rhoLiq: 500, latentHeat: 356, cpLiq: 2.52, alphaV: 0.0019
    },
    nitrogen: {
      name: 'Dry Nitrogen (N2 Utility)',
      phase: 'gas',
      mw: 28.01, k: 1.40, z: 1.00, viscCp: 0.018,
      rhoLiq: 808, latentHeat: 199, cpLiq: 2.04, alphaV: 0.0010
    },
    leanAmine: {
      name: 'Lean MDEA Amine Solution (Liquid)',
      phase: 'liquid',
      mw: 32.0, k: 1.32, z: 0.95, viscCp: 2.85,
      rhoLiq: 1035, latentHeat: 2150, cpLiq: 3.75, alphaV: 0.00045
    },
    coolingWater: {
      name: 'Cooling Water / Process Water',
      phase: 'liquid',
      mw: 18.02, k: 1.33, z: 0.98, viscCp: 0.89,
      rhoLiq: 998, latentHeat: 2257, cpLiq: 4.184, alphaV: 0.00021
    },
    viscousHydrocarbon: {
      name: 'Heavy Gas Oil / Viscous Liquid',
      phase: 'liquid',
      mw: 240.0, k: 1.08, z: 0.80, viscCp: 48.0,
      rhoLiq: 865, latentHeat: 250, cpLiq: 2.05, alphaV: 0.00083
    },
    hpSteam: {
      name: 'Superheated HP Steam',
      phase: 'steam',
      mw: 18.02, k: 1.30, z: 0.94, viscCp: 0.022,
      rhoLiq: 958, latentHeat: 1940, cpLiq: 4.22, alphaV: 0.00050
    },
    flashingCondensate: {
      name: 'Flashing Hydrocarbon Condensate (2-Phase)',
      phase: 'twophase',
      mw: 58.12, k: 1.12, z: 0.84, viscCp: 0.18,
      rhoLiq: 580, latentHeat: 320, cpLiq: 2.40, alphaV: 0.0015
    }
  };

  // =========================================================================
  // 2. UNIT CONVERSION HELPERS (SI <-> USC)
  // =========================================================================

  const Units = {
    // Mass flow: kg/h <-> lb/hr
    kgHrToLbHr: (v) => v * 2.20462262,
    lbHrToKgHr: (v) => v / 2.20462262,

    // Volumetric flow (Liquid): m³/h <-> US gpm
    m3HrToGpm: (v) => v * 4.4028675,
    gpmToM3Hr: (v) => v / 4.4028675,

    // Pressure: bar <-> psi, bar <-> kPa
    barToPsi: (v) => v * 14.5037738,
    psiToBar: (v) => v / 14.5037738,
    barToKpa: (v) => v * 100.0,
    kpaToBar: (v) => v / 100.0,

    // Temperature: °C <-> °F, K, °R
    cToF: (c) => (c * 9 / 5) + 32,
    fToC: (f) => (f - 32) * 5 / 9,
    cToK: (c) => c + 273.15,
    cToR: (c) => (c + 273.15) * 1.8,

    // Length / Area: m <-> ft, mm <-> in, mm² <-> in²
    mToFt: (m) => m * 3.2808399,
    ftToM: (ft) => ft / 3.2808399,
    mmToIn: (mm) => mm / 25.4,
    inToMm: (inch) => inch * 25.4,
    mm2ToIn2: (mm2) => mm2 / 645.16,
    in2ToMm2: (in2) => in2 * 645.16,

    // Density: kg/m³ <-> lb/ft³
    kgm3ToLbft3: (d) => d * 0.06242796,
    lbft3ToKgm3: (d) => d / 0.06242796,

    // Latent Heat: kJ/kg <-> BTU/lb
    kjKgToBtuLb: (h) => h * 0.4299226,
    btuLbToKjKg: (h) => h / 0.4299226,

    // Specific Heat: kJ/(kg·K) <-> BTU/(lb·°F)
    kjKgKToBtuLbF: (cp) => cp * 0.2388459,
    btuLbFToKjKgK: (cp) => cp / 0.2388459,

    // Heat Duty: kW <-> MMBTU/hr
    kwToMmbtuHr: (kw) => kw * 0.00341214,
    mmbtuHrToKw: (mb) => mb / 0.00341214
  };

  // =========================================================================
  // 3. API 521 OVERPRESSURE SCENARIO CALCULATIONS ("FROM BASE")
  // =========================================================================

  /**
   * Exact surface area of an axial cap of a 2:1 ellipsoidal head (semi-axes R, R, b = R/2),
   * measured from the head pole inward by depth h in [0, b = D/4].
   * Closed-form antiderivative of pi*R^2 * integral_{w1}^{1} sqrt(1 + 3*w^2) dw.
   */
  function ellip21AxialCapArea(D, h) {
    const R = D / 2;
    const b = D / 4;
    const hc = Math.max(0, Math.min(b, h));
    if (hc <= 0) return 0;
    const w1 = 1 - hc / b;
    const anti = (w) => 0.5 * w * Math.sqrt(1 + 3 * w * w) + Math.asinh(Math.sqrt(3) * w) / (2 * Math.sqrt(3));
    return Math.PI * R * R * (anti(1) - anti(w1));
  }

  /**
   * Exact wetted surface area of ONE 2:1 ellipsoidal head mounted on a horizontal vessel,
   * filled from the bottom up to liquid height h in [0, D].
   * Uses singularity-free Simpson integration on u = sin(t) in [arcsin(|eta|), pi/2].
   */
  function ellip21HorizSingleHeadWettedArea(D, h) {
    const R = D / 2;
    const hc = Math.max(0, Math.min(D, h));
    const full = ellip21AxialCapArea(D, D / 4);
    if (hc <= 0) return 0;
    if (hc >= D) return full;
    if (hc > R) return full - ellip21HorizSingleHeadWettedArea(D, D - hc);
    const eta = (hc - R) / R; // in [-1, 0]
    const t0 = Math.asin(Math.max(0, Math.min(1, -eta)));
    const t1 = Math.PI / 2;
    const N = 64;
    const dt = (t1 - t0) / N;
    let sum = 0;
    for (let i = 0; i <= N; i++) {
      const t = t0 + i * dt;
      const s = Math.sin(t);
      const cosPhi = s > 1e-12 ? Math.max(-1, Math.min(1, -eta / s)) : 1;
      const dPhi = 2 * Math.acos(cosPhi);
      const val = dPhi * s * Math.sqrt(1 - 0.75 * s * s);
      const w = (i === 0 || i === N) ? 1 : (i % 2 === 1 ? 4 : 2);
      sum += w * val;
    }
    return R * R * sum * dt / 3;
  }

  /**
   * 3A. External Fire — Liquid-Wetted Vessel (API 521 Section 4.4.13.2.4)
   * Calculates wetted surface area up to 7.62 m (25 ft) above fire grade with exact
   * partial-head geometry (flat, hemispherical, 2:1 ellipsoidal) in horizontal, vertical,
   * and spherical orientations, heat absorption Q, and vapor relief rate W = Q / lambda.
   */
  function calcFireLiquidVessel(params) {
    const {
      orientation = 'horizontal', // 'horizontal', 'vertical', 'spherical'
      headType = 'ellipsoidal',   // 'ellipsoidal' (2:1), 'hemispherical', 'flat'
      diameterM = 2.4,            // Vessel ID (m)
      lengthM = 8.0,              // Tangent-to-Tangent length (m)
      nllM = 1.6,                 // Normal Liquid Level from bottom of vessel (m)
      elevAboveGradeM = 1.8,      // Bottom of vessel elevation above fire source grade (m)
      drainageAdequate = true,    // Prompt firefighting & adequate drainage
      envFactorF = 1.0,           // Insulation / environmental factor F
      latentHeatKjKg = 338.0      // Latent heat at relieving pressure (kJ/kg)
    } = params;

    const D = Math.max(0.1, Number(diameterM));
    const R = D / 2;
    const L = Math.max(0.1, Number(lengthM));
    const headDepthM = headType === 'hemispherical' ? R : (headType === 'flat' ? 0 : D / 4);
    const maxVesselHeightM = orientation === 'vertical' ? (L + 2 * headDepthM) : D;
    const nll = Math.max(0, Math.min(Number(nllM), maxVesselHeightM));
    const zBot = Math.max(0, Number(elevAboveGradeM));
    const flameCeilingM = 7.62; // API 521 25 ft (7.62 m) flame height cutoff above grade

    // Effective liquid height inside vessel that is ALSO below 7.62 m above fire grade
    const maxWettedHeightInVessel = Math.max(0, flameCeilingM - zBot);
    const hEff = Math.min(nll, maxWettedHeightInVessel);

    const singleHeadFullArea = headType === 'hemispherical'
      ? 0.5 * Math.PI * D * D
      : (headType === 'flat' ? Math.PI * R * R : ellip21AxialCapArea(D, D / 4));

    let totalAreaM2 = 0;
    let shellWettedAreaM2 = 0;
    let headsWettedAreaM2 = 0;
    let wettedAreaM2 = 0;
    let geometryFormulaNote = '';

    if (orientation === 'horizontal') {
      const totalShellArea = Math.PI * D * L;
      const totalHeadsArea = 2 * singleHeadFullArea;
      totalAreaM2 = totalShellArea + totalHeadsArea;

      if (hEff <= 0) {
        shellWettedAreaM2 = 0;
        headsWettedAreaM2 = 0;
      } else if (hEff >= D) {
        shellWettedAreaM2 = totalShellArea;
        headsWettedAreaM2 = totalHeadsArea;
      } else {
        // Exact cylindrical shell wetted area: D * L * acos((R - hEff) / R)
        const cosHalfTheta = Math.max(-1, Math.min(1, (R - hEff) / R));
        const halfTheta = Math.acos(cosHalfTheta); // 0 to pi
        shellWettedAreaM2 = D * L * halfTheta;

        // Exact partial head wetted area (both heads combined)
        if (headType === 'flat') {
          const singleFlat = R * R * halfTheta - (R - hEff) * Math.sqrt(Math.max(0, 2 * R * hEff - hEff * hEff));
          headsWettedAreaM2 = 2 * singleFlat;
        } else if (headType === 'hemispherical') {
          // Two hemispheres form a sphere of diameter D: zone area = pi * D * hEff
          headsWettedAreaM2 = Math.PI * D * hEff;
        } else {
          headsWettedAreaM2 = 2 * ellip21HorizSingleHeadWettedArea(D, hEff);
        }
      }
      wettedAreaM2 = shellWettedAreaM2 + headsWettedAreaM2;
      geometryFormulaNote = `Horizontal Cylinder (${headType} partial heads, h_eff = ${hEff.toFixed(2)} m ≤ ${(flameCeilingM - zBot).toFixed(2)} m flame cap): A_shell = ${shellWettedAreaM2.toFixed(1)} m², A_heads = ${headsWettedAreaM2.toFixed(1)} m²`;
    } else if (orientation === 'vertical') {
      totalAreaM2 = Math.PI * D * L + 2 * singleHeadFullArea;

      const capFromPole = (hCap) => {
        if (headType === 'hemispherical') return Math.PI * D * Math.max(0, Math.min(R, hCap));
        if (headType === 'ellipsoidal') return ellip21AxialCapArea(D, hCap);
        return 0;
      };

      if (hEff <= 0) {
        shellWettedAreaM2 = 0;
        headsWettedAreaM2 = 0;
      } else {
        // 1. Bottom head: z in [0, headDepthM]
        let botHeadWet = 0;
        if (headType === 'flat') {
          botHeadWet = singleHeadFullArea; // flat bottom at z = 0 is fully wetted whenever hEff > 0
        } else {
          botHeadWet = capFromPole(Math.min(hEff, headDepthM));
        }

        // 2. Cylindrical shell: z in [headDepthM, headDepthM + L]
        const hShell = Math.max(0, Math.min(hEff - headDepthM, L));
        shellWettedAreaM2 = Math.PI * D * hShell;

        // 3. Top head: z in [headDepthM + L, L + 2*headDepthM]
        let topHeadWet = 0;
        if (headType === 'flat') {
          if (nll >= L && maxWettedHeightInVessel >= L) topHeadWet = singleHeadFullArea;
        } else {
          const hTop = Math.max(0, Math.min(hEff - headDepthM - L, headDepthM));
          if (hTop > 0) {
            topHeadWet = singleHeadFullArea - capFromPole(headDepthM - hTop);
          }
        }
        headsWettedAreaM2 = botHeadWet + topHeadWet;
      }
      wettedAreaM2 = shellWettedAreaM2 + headsWettedAreaM2;
      geometryFormulaNote = `Vertical Vessel (${headType} heads, depth ${headDepthM.toFixed(2)} m, h_eff = ${hEff.toFixed(2)} m from bottom): A_shell = ${shellWettedAreaM2.toFixed(1)} m², A_heads = ${headsWettedAreaM2.toFixed(1)} m²`;
    } else {
      // Spherical vessel: zone area = pi * D * h; API 521 requires at least hemisphere up to equator when liquid is present below flame ceiling
      totalAreaM2 = Math.PI * D * D;
      const hSphere = hEff > 0
        ? Math.min(D, Math.max(hEff, Math.min(R, maxWettedHeightInVessel)))
        : 0;
      shellWettedAreaM2 = Math.PI * D * hSphere;
      headsWettedAreaM2 = 0;
      wettedAreaM2 = shellWettedAreaM2;
      geometryFormulaNote = `Spherical Vessel (A_ws = π · D · h_eff, h_sphere = ${hSphere.toFixed(2)} m)`;
    }

    // API 521 Heat Absorption Equation (SI):
    // With adequate drainage & firefighting: Q (Watts) = 43,200 * F * A_ws^0.82
    // Without adequate drainage:            Q (Watts) = 70,900 * F * A_ws^0.82
    const cFireSI = drainageAdequate ? 43200 : 70900;
    const cFireUSC = drainageAdequate ? 21000 : 34500;
    const F = Math.max(0.01, Number(envFactorF));
    const heatDutyWatts = cFireSI * F * Math.pow(Math.max(0, wettedAreaM2), 0.82);
    const heatDutyKw = heatDutyWatts / 1000.0;

    // Relief rate W (kg/h) = (Q_kW * 3600) / latentHeat (kJ/kg)
    const lambda = Math.max(10, Number(latentHeatKjKg));
    const latentHeatBtuLb = Units.kjKgToBtuLb(lambda);
    const reliefRateKgHr = (heatDutyKw * 3600.0) / lambda;
    const nearCriticalWarning = lambda < 115.0
      ? `Latent heat (${lambda.toFixed(1)} kJ/kg = ${latentHeatBtuLb.toFixed(1)} Btu/lb) is below 115 kJ/kg (50 Btu/lb). Near the critical point, API 521 §4.4.13.2.4 notes that the latent-heat boiling method loses validity — use Step 1I (Supercritical EOS) or API 521's 115 kJ/kg (50 Btu/lb) lower-bound approximation when rigorous data are unavailable.`
      : '';

    return {
      scenarioKey: 'fire_liquid',
      scenarioName: 'External Fire — Wetted Vessel (API 521 §4.4.13.2.4)',
      allowedOverpressurePct: 21.0,
      totalAreaM2,
      shellWettedAreaM2,
      headsWettedAreaM2,
      headDepthM,
      wettedAreaM2,
      wettedAreaFt2: Units.mToFt(1) * Units.mToFt(1) * wettedAreaM2,
      hEffM: hEff,
      maxWettedHeightInVesselM: maxWettedHeightInVessel,
      cFireSI,
      cFireUSC,
      envFactorF: F,
      heatDutyKw,
      heatDutyMmbtuHr: Units.kwToMmbtuHr(heatDutyKw),
      latentHeatKjKg: lambda,
      latentHeatBtuLb,
      nearCriticalWarning,
      reliefRateKgHr,
      reliefRateLbHr: Units.kgHrToLbHr(reliefRateKgHr),
      geometryFormulaNote
    };
  }

  /**
   * 3B. External Fire — Unwetted / Gas-Filled Vessel (API 521 §4.4.13.2.7)
   *   T1 (°R) = Tn × P1 / Pn
   *   F'_USC = (0.1406 / (C_USC × Kd)) × (Tw − T1)^1.25 / T1^0.6506,   F'_USC ≥ 0.01 (API 521 floor)
   *   A (in²) = F'_USC × A' (ft²) / √P1 (psia)
   *   Equivalent mass rate:
   *     USC: W (lb/h) = 0.1406 × √(M × P1) × A' × (Tw − T1)^1.25 / T1^1.1506  (when F' ≥ 0.01)
   *     SI:  W (kg/h) = 0.2772 × √(M × P1_kPaa) × A'_m² × (Tw_K − T1_K)^1.25 / T1_K^1.1506
   * Assumes an uninsulated vessel, no credit for firefighting.
   */
  function calcFireGasVessel(params) {
    const {
      exposedAreaM2 = 45.0,
      setPressureBarg = 25.0,
      operatingPressureBarg = 20.0,
      atmPressureBara = 1.01325,
      normalGasTempC = 65.0,
      maxWallTempC = 593.0, // 1100 °F recommended carbon steel limit
      mw = 28.0,
      k = 1.30,
      kd = 0.975
    } = params;

    const AsM2 = Math.max(0.01, Number(exposedAreaM2));
    const AsFt2 = AsM2 * 10.7639104;
    const P1Bara = Number(setPressureBarg) * 1.21 + Number(atmPressureBara);
    const PnBara = Math.max(0.1, Number(operatingPressureBarg) + Number(atmPressureBara));
    const P1Psia = Units.barToPsi(P1Bara);
    const TnR = Units.cToR(Number(normalGasTempC));
    const T1R = TnR * (P1Bara / PnBara);
    const TwR = Units.cToR(Number(maxWallTempC));
    const MW = Math.max(2, Number(mw));
    const K = (Number.isFinite(Number(k)) && Number(k) > 1.01) ? Number(k) : 1.30;
    const Kd = (Number.isFinite(Number(kd)) && Number(kd) > 0.1 && Number(kd) <= 1.0) ? Number(kd) : 0.975;
    const dT = Math.max(0, TwR - T1R);

    const C_USC = 520.0 * Math.sqrt(K * Math.pow(2.0 / (K + 1.0), (K + 1.0) / (K - 1.0)));
    const fPrimeUscCalc = dT > 0
      ? (0.1406 / (C_USC * Kd)) * Math.pow(dT, 1.25) / Math.pow(T1R, 0.6506)
      : 0;
    const fPrimeMinApplied = fPrimeUscCalc < 0.01;
    const fPrimeUscUsed = Math.max(0.01, fPrimeUscCalc);
    // Exact SI F' conversion for A(mm²) = F'_SI · A'(m²) / √P1(kPaa): 0.01 USC -> 182.35 SI (API 521 uses 182)
    const fPrimeSiCalc = fPrimeUscCalc * 18235.0;
    const fPrimeSiUsed = fPrimeUscUsed * 18235.0;

    const reqAreaIn2Direct = (fPrimeUscUsed * AsFt2) / Math.sqrt(Math.max(1e-6, P1Psia));
    const reqAreaMm2Direct = Units.in2ToMm2(reqAreaIn2Direct);
    // Equivalent mass rate consistent with API 520 critical gas flow (Z = 1, Kb = Kc = 1):
    // When fPrimeMinApplied === false, C_USC * Kd cancels identically to 0.1406 * sqrt(M*P1) * A' * dT^1.25 / T1^1.1506.
    const wLbHr = (C_USC * Kd * P1Psia * reqAreaIn2Direct) / Math.sqrt(T1R / MW);
    const reliefRateKgHr = Units.lbHrToKgHr(wLbHr);

    let wallTempWarning = '';
    if (dT <= 0) {
      wallTempWarning = 'Relieving gas temperature T₁ ≥ wall temperature T_w — API 521 minimum F\' = 0.01 (USC) / 182 (SI) floor applied; verify vessel wall rupture risk.';
    } else if (fPrimeMinApplied) {
      wallTempWarning = `Calculated F' (${fPrimeUscCalc.toFixed(5)} USC) is below API 521 §4.4.13.2.7 minimum 0.01 (182 SI) — minimum floor F' = 0.01 applied.`;
    }

    return {
      scenarioKey: 'fire_gas',
      scenarioName: 'External Fire — Unwetted Gas Vessel (API 521 §4.4.13.2.7)',
      allowedOverpressurePct: 21.0,
      exposedAreaM2: AsM2,
      exposedAreaFt2: AsFt2,
      P1Bara,
      P1Psia,
      PnBara,
      T1R,
      T1C: T1R / 1.8 - 273.15,
      TwR,
      kUsed: K,
      kdUsed: Kd,
      C_USC,
      fPrimeUscCalc,
      fPrimeUscUsed,
      fPrimeSiCalc,
      fPrimeSiUsed,
      fPrimeMinApplied,
      reqAreaIn2Direct,
      reqAreaMm2Direct,
      wallTempWarning,
      reliefRateKgHr,
      reliefRateLbHr: wLbHr
    };
  }

  /**
   * 3C. Blocked Outlet (API 521 §4.4.2)
   * Relief rate equals maximum upstream source capability at relieving pressure minus credited outflows.
   */
  function calcBlockedOutlet(params) {
    const {
      sourceType = 'pump_compressor', // 'pump_compressor', 'upstream_header'
      maxInflowKgHr = 28500,
      creditedOutflowKgHr = 0,
      safetyMarginFactor = 1.0
    } = params;

    const netFlow = Math.max(0, (Number(maxInflowKgHr) - Number(creditedOutflowKgHr)) * Number(safetyMarginFactor));
    return {
      scenarioKey: 'blocked_outlet',
      scenarioName: 'Blocked Outlet — Maximum Upstream Inflow (API 521 §4.4.2)',
      allowedOverpressurePct: 10.0,
      sourceType,
      maxInflowKgHr: Number(maxInflowKgHr),
      creditedOutflowKgHr: Number(creditedOutflowKgHr),
      safetyMarginFactor: Number(safetyMarginFactor),
      reliefRateKgHr: netFlow,
      reliefRateLbHr: Units.kgHrToLbHr(netFlow)
    };
  }

  /**
   * Typical IEC 60534-2-1 pressure-differential ratio factors x_T at full opening by valve style
   * (representative catalogue magnitudes — confirm against vendor data for the actual trim).
   */
  const CV_XT_TYPICAL = {
    globe_single: 0.72,
    globe_cage: 0.70,
    globe_double: 0.70,
    eccentric_plug: 0.42,
    ball_segmented: 0.32,
    ball_full: 0.20,
    butterfly: 0.30
  };

  /**
   * 3D. Control Valve Failure / Inadvertent Opening (API 521 §4.4.8)
   * Calculates maximum flow through failed-open control valve (plus optional partial bypass)
   * using ISA-75.01 / IEC 60534 Cv equations at relieving pressure P1.
   */
  function calcControlValveFailure(params) {
    const {
      fluidPhase = 'gas',       // 'gas' or 'liquid'
      ratedCv = 85.0,           // Control valve max rated Cv
      bypassCv = 0.0,           // Bypass valve Cv if credited open
      upstreamPressBarg = 42.0, // Upstream header pressure (barg)
      setPressureBarg = 18.0,   // Protected equipment set pressure (barg)
      atmPressureBara = 1.01325,
      tempC = 45.0,
      mw = 20.5,
      z = 0.90,
      rhoLiqKgM3 = 820.0,
      k = 1.3,                  // Ratio of specific heats (for F_gamma = k/1.4)
      valveType = 'globe_single', // Valve style for typical x_T (see CV_XT_TYPICAL)
      xT = null,                // Override pressure-differential ratio factor x_T
      normalFlowCreditKgHr = 4500.0 // Normal flow credited when downstream remains open
    } = params;

    const totalCv = Math.max(0, Number(ratedCv) + Number(bypassCv));
    const P_upBara = Number(upstreamPressBarg) + Number(atmPressureBara);
    const P_1Bara = Number(setPressureBarg) * 1.10 + Number(atmPressureBara);
    const dPBar = Math.max(0.01, P_upBara - P_1Bara);

    let maxCvFlowKgHr = 0;
    let equationNote = '';

    if (fluidPhase === 'liquid') {
      const SG = Math.max(0.1, Number(rhoLiqKgM3) / 999.0);
      const dPPsi = Units.barToPsi(dPBar);
      // Q (gpm) = Cv * sqrt(dP_psi / SG)
      const qGpm = totalCv * Math.sqrt(dPPsi / SG);
      const qM3Hr = Units.gpmToM3Hr(qGpm);
      maxCvFlowKgHr = qM3Hr * Number(rhoLiqKgM3);
      equationNote = `Liquid ISA Cv: Q = Cv · √(ΔP / SG) = ${qGpm.toFixed(1)} US gpm (${qM3Hr.toFixed(1)} m³/h)`;
    } else {
      // Gas ISA-75.01 / IEC 60534-2-1 Eq. (N8 = 94.8 for W in kg/h, P_up in bara):
      // W (kg/h) = 94.8 * Cv * P_up(bara) * Y * sqrt(x * MW / (T_K * Z))
      // Choked when x >= F_gamma * x_T  (F_gamma = k / 1.4; x_T depends on valve style, IEC 60534-2-1 Table 2 typical values)
      const T_K = Units.cToK(Number(tempC));
      const F_gamma = Math.max(0.5, Math.min(1.5, Number(k) / 1.4));
      const xT_eff = Number.isFinite(Number(xT)) && Number(xT) > 0 ? Number(xT) : (CV_XT_TYPICAL[valveType] ?? CV_XT_TYPICAL.globe_single);
      const xChoked = F_gamma * xT_eff;
      const xRaw = dPBar / Math.max(0.1, P_upBara);
      const x = Math.min(xChoked, xRaw);
      const Y = Math.max(2 / 3, 1 - (x / (3 * xChoked))); // expansion factor
      maxCvFlowKgHr = 94.8 * totalCv * P_upBara * Y * Math.sqrt((x * Number(mw)) / (T_K * Number(z)));
      equationNote = `Gas IEC 60534-2-1 (N₈ = 94.8, F_γ = k/1.4 = ${F_gamma.toFixed(3)}, x_T = ${xT_eff.toFixed(2)} [${valveType}], x = ${x.toFixed(3)}${xRaw > xChoked ? ' choked' : ''}, Y = ${Y.toFixed(3)})`;
    }

    const netReliefKgHr = Math.max(0, maxCvFlowKgHr - Number(normalFlowCreditKgHr));

    return {
      scenarioKey: 'cv_failure',
      scenarioName: 'Control Valve Failure — Fail Open (API 521 §4.4.8)',
      allowedOverpressurePct: 10.0,
      totalCv,
      P_upBara,
      P_1Bara,
      dPBar,
      maxCvFlowKgHr,
      normalFlowCreditKgHr: Number(normalFlowCreditKgHr),
      reliefRateKgHr: netReliefKgHr,
      reliefRateLbHr: Units.kgHrToLbHr(netReliefKgHr),
      equationNote
    };
  }

  /**
   * 3E. Thermal / Hydraulic Expansion (API 521 §4.4.12)
   * Volumetric expansion rate: q (m³/h) = (3600 * alpha_v * Q_kW) / (rho_kg_m3 * Cp_kJ_kgK)
   * Mass relief rate: W (kg/h) = (3600 * alpha_v * Q_kW) / Cp_kJ_kgK
   */
  function calcThermalExpansion(params) {
    const {
      heatInputKw = 350.0,        // Exchanger blocked-in duty or solar radiation (kW)
      alphaVPerC = 0.00083,       // Cubical expansion coefficient (1/°C)
      cpLiqKjKgK = 2.20,          // Specific heat capacity of trapped liquid (kJ/kg·K)
      rhoLiqKgM3 = 810.0          // Liquid density (kg/m³)
    } = params;

    const Q = Math.max(0, Number(heatInputKw));
    const alpha = Math.max(0.00005, Number(alphaVPerC));
    const cp = Math.max(0.2, Number(cpLiqKjKgK));
    const rho = Math.max(100, Number(rhoLiqKgM3));

    const reliefRateKgHr = (3600.0 * alpha * Q) / cp;
    const volFlowM3Hr = reliefRateKgHr / rho;
    const volFlowGpm = Units.m3HrToGpm(volFlowM3Hr);

    return {
      scenarioKey: 'thermal_expansion',
      scenarioName: 'Thermal / Hydraulic Expansion (API 521 §4.4.12)',
      allowedOverpressurePct: 10.0,
      heatInputKw: Q,
      alphaVPerC: alpha,
      cpLiqKjKgK: cp,
      rhoLiqKgM3: rho,
      volFlowM3Hr,
      volFlowGpm,
      reliefRateKgHr,
      reliefRateLbHr: Units.kgHrToLbHr(reliefRateKgHr)
    };
  }

  /**
   * 3F. Heat Exchanger Tube Rupture (API 521 §4.4.14)
   * Double-ended guillotine tube break: flow enters from both tube ends (2 * A_tube).
   * Gas branch checks pressure ratio r = P_lp / P_hp against critical ratio r_c = (2/(k+1))^(k/(k-1))
   * and evaluates either choked (critical) or subcritical compressible isentropic orifice flow.
   */
  function calcTubeRupture(params) {
    const {
      hpFluidPhase = 'liquid',  // 'liquid', 'gas', or 'flashing'
      tubeIdMm = 15.7,          // Exchanger tube ID (mm), e.g. 3/4" BWG 14
      hpPressureBarg = 65.0,    // High-pressure side design/operating pressure (barg)
      lpSetPressureBarg = 15.0, // Low-pressure side PSV set pressure (barg)
      atmPressureBara = 1.01325,
      dischargeCoeffCd = 0.70,  // Editable orifice Cd (company standards typically 0.60–1.00)
      omegaHp = 0.80,           // Leung omega parameter for flashing liquid HP side
      lpSideLiquidFull = false, // Whether LP side is liquid-full (checks liquid displacement + dynamic surge)
      rhoLpKgM3 = 850.0,        // LP-side liquid density (kg/m³) when lpSideLiquidFull is true
      rhoHpKgM3 = 780.0,
      mwHp = 22.0,
      kHp = 1.26,
      zHp = 0.90,
      tempHpC = 85.0
    } = params;

    const dMm = Math.max(2, Number(tubeIdMm));
    const singleTubeAreaMm2 = (Math.PI / 4) * dMm * dMm;
    const totalBreakAreaMm2 = 2 * singleTubeAreaMm2; // Double-ended guillotine break
    const totalBreakAreaM2 = totalBreakAreaMm2 * 1e-6;

    const P_hpBara = Number(hpPressureBarg) + Number(atmPressureBara);
    const P_lpBara = Number(lpSetPressureBarg) * 1.10 + Number(atmPressureBara);
    const Cd = (Number.isFinite(Number(dischargeCoeffCd)) && Number(dischargeCoeffCd) >= 0.50 && Number(dischargeCoeffCd) <= 1.00)
      ? Number(dischargeCoeffCd)
      : 0.70;

    let reliefRateKgHr = 0;
    let flowRegime = '';
    let pressureRatio = P_hpBara > 0 ? P_lpBara / P_hpBara : 1;
    let criticalPressureRatio = null;
    let isCritical = null;
    let F2 = null;
    let G_flashingKgM2s = null;
    let omegaUsed = null;
    let warning = '';
    let dynamicWarning = '';
    let displacedLpLiquidKgHr = null;
    let displacedLpVolM3Hr = null;

    if (!(P_hpBara > P_lpBara)) {
      flowRegime = 'NO FLOW (P_hp ≤ P_lp)';
      warning = `High-pressure side (${P_hpBara.toFixed(2)} bara) does not exceed LP relieving pressure (${P_lpBara.toFixed(2)} bara) — no forward tube-rupture relief flow.`;
    } else if (hpFluidPhase === 'liquid') {
      const rho = Math.max(100, Number(rhoHpKgM3));
      const dP_Pa = (P_hpBara - P_lpBara) * 1e5;
      // Orifice equation: m_dot (kg/s) = Cd * A_break * sqrt(2 * rho * dP)
      const mDotKgS = Cd * totalBreakAreaM2 * Math.sqrt(2 * rho * dP_Pa);
      reliefRateKgHr = mDotKgS * 3600.0;
      flowRegime = 'SUBCOOLED LIQUID ORIFICE FLOW';
    } else if (hpFluidPhase === 'flashing') {
      // Flashing HP liquid across 2 * A_tube via API 520 Pt I Annex C Leung Omega HEM mass flux
      const rho0 = Math.max(50, Number(rhoHpKgM3));
      const omega = Math.max(0.05, Number(omegaHp) || 0.80);
      omegaUsed = omega;
      const eta_c = Math.max(
        0.35,
        Math.min(
          0.95,
          Math.pow(
            1.0 + (1.0446 - 0.0093431 * Math.sqrt(omega)) * Math.pow(omega, -0.56261),
            -0.70356 + 0.014685 * Math.log(omega)
          )
        )
      );
      criticalPressureRatio = eta_c;
      pressureRatio = P_lpBara / P_hpBara;
      isCritical = pressureRatio <= eta_c;
      const eta = isCritical ? eta_c : pressureRatio;
      const numTerm = Math.max(1e-9, -2.0 * (omega * Math.log(eta) + (omega - 1.0) * (1.0 - eta)));
      const denTerm = omega * (1.0 / eta - 1.0) + 1.0;
      const G_star = Math.sqrt(numTerm) / denTerm;
      G_flashingKgM2s = G_star * Math.sqrt(P_hpBara * 1e5 * rho0);
      reliefRateKgHr = Cd * totalBreakAreaM2 * G_flashingKgM2s * 3600.0;
      flowRegime = isCritical ? `FLASHING LIQUID CHOKED (ω=${omega.toFixed(2)})` : `FLASHING LIQUID SUBCRITICAL (ω=${omega.toFixed(2)})`;
    } else {
      // Compressible gas flow across 2 * A_tube: check critical vs. subcritical pressure ratio
      const K = Math.max(1.001, Number(kHp));
      const MW = Math.max(2.0, Number(mwHp));
      const Z = Math.max(0.1, Number(zHp));
      const T_K = Units.cToK(Number(tempHpC));
      const P_hpKpaa = P_hpBara * 100.0;
      const P_lpKpaa = P_lpBara * 100.0;

      criticalPressureRatio = Math.pow(2.0 / (K + 1.0), K / (K - 1.0));
      pressureRatio = P_lpBara / P_hpBara;
      isCritical = pressureRatio <= criticalPressureRatio;

      if (isCritical) {
        // Critical (choked) flow: W (kg/h) = C_SI * Cd * A_mm2 * P_hp_kPaa * sqrt(MW / (Z * T_K))
        const cSI = 0.039481 * Math.sqrt(K * Math.pow(2.0 / (K + 1.0), (K + 1.0) / (K - 1.0)));
        reliefRateKgHr = cSI * Cd * totalBreakAreaMm2 * P_hpKpaa * Math.sqrt(MW / (Z * T_K));
        flowRegime = 'CRITICAL (CHOKED) GAS';
      } else {
        // Subcritical isentropic compressible orifice flow (API 520 §5.6.3.2 F2 form):
        const r = pressureRatio;
        F2 = Math.sqrt((K / (K - 1.0)) * Math.pow(r, 2.0 / K) * ((1.0 - Math.pow(r, (K - 1.0) / K)) / (1.0 - r)));
        const dP_kPa = P_hpKpaa - P_lpKpaa;
        reliefRateKgHr = ((Cd * totalBreakAreaMm2 * F2) / 17.91) * Math.sqrt((MW * P_hpKpaa * dP_kPa) / (Z * T_K));
        flowRegime = 'SUBCRITICAL GAS';
      }
    }

    // LP liquid-full displacement & API 521 §4.4.14 high-ΔP transient surge screening
    if (lpSideLiquidFull && reliefRateKgHr > 0) {
      const rhoLp = Math.max(200, Number(rhoLpKgM3) || 850);
      if (hpFluidPhase === 'liquid') {
        displacedLpVolM3Hr = reliefRateKgHr / Math.max(100, Number(rhoHpKgM3) || 780);
      } else if (hpFluidPhase === 'flashing') {
        // Homogeneous specific volume expanded to LP relieving pressure: v(P_lp) = v0 * [omega * (P_hp/P_lp - 1) + 1]
        const v0 = 1.0 / Math.max(50, Number(rhoHpKgM3) || 780);
        const vLp = v0 * ((omegaUsed || 0.8) * (P_hpBara / P_lpBara - 1.0) + 1.0);
        displacedLpVolM3Hr = reliefRateKgHr * vLp;
      } else {
        // Gas entering liquid-full LP side: volumetric displacement at LP relieving pressure P_lp
        const T_K = Units.cToK(Number(tempHpC));
        const rhoGasLp = (P_lpBara * 1e5 * Math.max(2, Number(mwHp))) / (Math.max(0.1, Number(zHp)) * 8314.46 * T_K);
        displacedLpVolM3Hr = reliefRateKgHr / Math.max(0.1, rhoGasLp);
      }
      displacedLpLiquidKgHr = displacedLpVolM3Hr * rhoLp;

      const dP_bar = P_hpBara - P_lpBara;
      const lpHydrotestBarg = Number(lpSetPressureBarg) * 1.5; // ASME VIII Div. 1 hydrotest basis
      if (dP_bar >= 70.0 || Number(hpPressureBarg) > lpHydrotestBarg) {
        dynamicWarning = `API 521 §4.4.14 Dynamic Surge Warning: LP side is liquid-full with high ΔP (${dP_bar.toFixed(1)} bar / ${Units.barToPsi(dP_bar).toFixed(0)} psi). Steady-state PSV sizing alone may not prevent transient pressure-wave overpressure — perform dynamic transient analysis or consider rupture disc / LP design upgrade (two-thirds rule).`;
      } else {
        dynamicWarning = `LP side is liquid-full: verify PSV against both HP fluid inflow (${reliefRateKgHr.toFixed(0)} kg/h) and displaced LP liquid volume (${displacedLpVolM3Hr.toFixed(1)} m³/h ≈ ${displacedLpLiquidKgHr.toFixed(0)} kg/h LP liquid).`;
      }
    }

    return {
      scenarioKey: 'tube_rupture',
      scenarioName: 'Heat Exchanger Tube Rupture — Double-Ended (API 521 §4.4.14)',
      allowedOverpressurePct: 10.0,
      hpFluidPhase,
      tubeIdMm: dMm,
      singleTubeAreaMm2,
      totalBreakAreaMm2,
      P_hpBara,
      P_lpBara,
      Cd,
      omegaUsed,
      G_flashingKgM2s,
      pressureRatio,
      criticalPressureRatio,
      isCritical,
      F2,
      flowRegime,
      lpSideLiquidFull: Boolean(lpSideLiquidFull),
      rhoLpKgM3: Number(rhoLpKgM3) || 850,
      displacedLpVolM3Hr,
      displacedLpLiquidKgHr,
      warning,
      dynamicWarning,
      reliefRateKgHr,
      reliefRateLbHr: Units.kgHrToLbHr(reliefRateKgHr)
    };
  }

  /**
   * 3G. Abnormal Heat Input / Reboiler or Fired Heater Surge (API 521 §4.4.5 & §4.4.6)
   * Supports:
   *   - 'clean_valve_limited': Clean-exchanger duty at relieving conditions or max wide-open heating valve duty (API 521 §4.4.5 basis)
   *   - 'surge_factor': Quick screening multiplier Q_normal × F_surge
   * W (kg/h) = 3600 * max(0, Q_max - Q_condenser_credit) / lambda
   */
  function calcAbnormalHeatInput(params = {}) {
    const {
      heatSourceType = 'reboiler_steam', // 'reboiler_steam' | 'hot_oil_coil' | 'fired_heater'
      dutyBasis = 'surge_factor',        // 'clean_valve_limited' | 'surge_factor'
      heaterTag = 'E-2004 Reboiler (TV-2042)',
      heatingMediumBarg = 18.0,
      normalDutyKw = 1450.0,
      abnormalSurgeFactor = 1.65,
      maxCleanValveDutyKw = null,
      creditedCondenserDutyKw = 0.0,
      latentHeatKjKg = 338.0
    } = params;

    const qNormKw = Math.max(0, Number(normalDutyKw));
    const fSurge = Math.max(1.0, Number(abnormalSurgeFactor));
    const useCleanBasis = dutyBasis === 'clean_valve_limited' && Number.isFinite(Number(maxCleanValveDutyKw)) && Number(maxCleanValveDutyKw) >= 0;
    const qCleanKw = useCleanBasis ? Number(maxCleanValveDutyKw) : qNormKw * fSurge;
    const qCondCreditKw = Math.max(0, Number(creditedCondenserDutyKw ?? params.condenserCreditKw ?? 0));
    const lambda = Math.max(20.0, Number(latentHeatKjKg));

    const maxAbnormalDutyKw = useCleanBasis ? qCleanKw : qNormKw * fSurge;
    const netHeatInputKw = Math.max(0, maxAbnormalDutyKw - qCondCreditKw);
    const reliefRateKgHr = (netHeatInputKw * 3600.0) / lambda;

    return {
      scenarioKey: 'abnormal_heat',
      scenarioName: 'Abnormal Heat Input — Reboiler / Heater Fail-Open (API 521 §4.4.5)',
      allowedOverpressurePct: 10.0,
      heatSourceType,
      dutyBasis: useCleanBasis ? 'clean_valve_limited' : 'surge_factor',
      heaterTag,
      heatingMediumBarg: Number(heatingMediumBarg),
      normalDutyKw: qNormKw,
      abnormalSurgeFactor: fSurge,
      maxCleanValveDutyKw: qCleanKw,
      maxAbnormalDutyKw,
      creditedCondenserDutyKw: qCondCreditKw,
      condenserCreditKw: qCondCreditKw,
      netHeatInputKw,
      netHeatDutyKw: netHeatInputKw,
      netHeatInputMmbtuHr: Units.kwToMmbtuHr(netHeatInputKw),
      netHeatDutyMmbtuHr: Units.kwToMmbtuHr(netHeatInputKw),
      latentHeatKjKg: lambda,
      reliefRateKgHr,
      reliefRateLbHr: Units.kgHrToLbHr(reliefRateKgHr)
    };
  }

  // =========================================================================
  // 4. API 520 PART I ORIFICE SIZING ENGINE (GAS, LIQUID, STEAM, TWO-PHASE)
  // =========================================================================

  /**
   * Computes backpressure correction factor Kb (Gas/Vapor/Steam) or Kw (Liquid)
   * for balanced bellows valves, digitized from API 520 Part I Fig. 30 / Fig. 32.
   * Input is GAUGE backpressure as a fraction of GAUGE set pressure (Pb/Ps).
   * These are generic curves — use vendor-certified factors for final design.
   */
  function computeBackpressureFactor(valveType, gaugeBackRatio, overpressurePct, fluidPhase) {
    const pct = Math.max(0, Math.min(99, gaugeBackRatio * 100));
    if (valveType !== 'bellows') {
      // Conventional (within its backpressure limit) and pilot valves: Kb = 1.0
      return 1.0;
    }
    if (fluidPhase === 'liquid') {
      // Fig. 32: Kw = 1.0 up to 15 %, then linear to ≈0.70 at 50 %
      if (pct <= 15) return 1.0;
      return Math.max(0.50, 1.0 - (pct - 15) * (0.30 / 35));
    }
    // Fig. 30: Kb = 1.0 up to a breakpoint that depends on overpressure, then ≈ −0.015 per %
    const op = Number(overpressurePct);
    const breakpoint = op >= 21 ? 50 : (op >= 16 ? 38 : 30);
    if (pct <= breakpoint) return 1.0;
    return Math.max(0.50, 1.0 - (pct - breakpoint) * 0.015);
  }

  /**
   * Select API 526 Standard Orifice from Required Area (mm² or in²)
   */
  function selectApi526Orifice(reqAreaMm2) {
    const areaMm2 = Number(reqAreaMm2);
    if (!Number.isFinite(areaMm2) || areaMm2 <= 0) {
      return {
        letter: 'INVALID',
        areaIn2: 0,
        areaMm2: 0,
        inletOutFlange: 'N/A',
        dOrificeMm: 0,
        exceedsSingleValve: false,
        numValvesRequired: 0,
        utilizationPct: 0,
        marginPct: 0
      };
    }
    for (const o of API_526_ORIFICES) {
      if (o.areaMm2 >= areaMm2) {
        const utilizationPct = o.areaMm2 > 0 ? (areaMm2 / o.areaMm2) * 100.0 : 0;
        return {
          ...o,
          exceedsSingleValve: false,
          numValvesRequired: 1,
          utilizationPct,
          marginPct: 100.0 - utilizationPct
        };
      }
    }
    // If larger than a single 'T' orifice, compute number of parallel 'T' valves needed
    const tOrifice = API_526_ORIFICES[API_526_ORIFICES.length - 1];
    const numValves = Math.ceil(areaMm2 / tOrifice.areaMm2);
    const totalInstalledAreaMm2 = numValves * tOrifice.areaMm2;
    const utilizationPct = (areaMm2 / totalInstalledAreaMm2) * 100.0;
    return {
      letter: `${numValves} × T`,
      areaIn2: numValves * tOrifice.areaIn2,
      areaMm2: totalInstalledAreaMm2,
      inletOutFlange: `${numValves} × (${tOrifice.inletOutFlange})`,
      dOrificeMm: tOrifice.dOrificeMm,
      exceedsSingleValve: true,
      numValvesRequired: numValves,
      utilizationPct,
      marginPct: 100.0 - utilizationPct
    };
  }

  /**
   * IAPWS-IF97 Region 4 backward saturation temperature T_sat(P) for water/steam.
   * Valid from 0.00611 bara (triple point) to 220.64 bara (critical point); accuracy < 0.05 °F.
   */
  function steamSatTempC(pBara) {
    const pMpa = Math.max(0.000611213, Math.min(22.064, Number(pBara) * 0.1));
    const n = [0, 0.11670521452767e4, -0.72421316703206e6, -0.17073846940092e2,
      0.12020824702470e5, -0.32325550322333e7, 0.14915108613530e2,
      -0.48232657361591e4, 0.40511340542057e6, -0.23855557567849, 0.65017534844798e3];
    const beta = Math.pow(pMpa, 0.25);
    const E = beta * beta + n[3] * beta + n[6];
    const F = n[1] * beta * beta + n[4] * beta + n[7];
    const G = n[2] * beta * beta + n[5] * beta + n[8];
    const D = (2 * G) / (-F - Math.sqrt(Math.max(0, F * F - 4 * E * G)));
    const T_K = (n[10] + D - Math.sqrt(Math.max(0, (n[10] + D) * (n[10] + D) - 4 * (n[9] + n[10] * D)))) / 2;
    return T_K - 273.15;
  }
  const steamSatTempF = (pPsia) => Units.cToF(steamSatTempC(Units.psiToBar(pPsia)));

  /**
   * API 520 Part I Table 9 — Superheat Correction Factors K_sh.
   * Rows: flowing/relieving pressure P1 (psia), 15 to 3000 psia.
   * Columns: total steam temperature T1 (°F), 300 to 1200 °F.
   * null entries indicate T <= T_sat(P1) where steam is saturated (K_sh = 1.0).
   */
  const API_520_KSH_TEMPS_F = [300, 400, 500, 600, 700, 800, 900, 1000, 1100, 1200];
  const API_520_KSH_TABLE = [
    // [P1_psia, [300, 400, 500, 600, 700, 800, 900, 1000, 1100, 1200]]
    [15,   [1.00, 0.98, 0.93, 0.88, 0.84, 0.80, 0.77, 0.74, 0.72, 0.70]],
    [20,   [1.00, 0.98, 0.93, 0.88, 0.84, 0.80, 0.77, 0.74, 0.72, 0.70]],
    [40,   [1.00, 0.99, 0.93, 0.88, 0.84, 0.81, 0.77, 0.74, 0.72, 0.70]],
    [60,   [1.00, 0.99, 0.93, 0.88, 0.84, 0.81, 0.77, 0.75, 0.72, 0.70]],
    [80,   [null, 0.99, 0.93, 0.88, 0.84, 0.81, 0.77, 0.75, 0.72, 0.70]],
    [100,  [null, 0.99, 0.94, 0.89, 0.84, 0.81, 0.77, 0.75, 0.72, 0.70]],
    [120,  [null, 0.99, 0.94, 0.89, 0.84, 0.81, 0.78, 0.75, 0.72, 0.70]],
    [140,  [null, 0.99, 0.94, 0.89, 0.85, 0.81, 0.78, 0.75, 0.72, 0.70]],
    [160,  [null, 0.99, 0.94, 0.89, 0.85, 0.81, 0.78, 0.75, 0.72, 0.70]],
    [180,  [null, 0.99, 0.94, 0.89, 0.85, 0.81, 0.78, 0.75, 0.72, 0.70]],
    [200,  [null, 0.99, 0.95, 0.89, 0.85, 0.81, 0.78, 0.75, 0.72, 0.70]],
    [220,  [null, 0.99, 0.95, 0.89, 0.85, 0.81, 0.78, 0.75, 0.72, 0.70]],
    [240,  [null, 1.00, 0.95, 0.90, 0.85, 0.81, 0.78, 0.75, 0.72, 0.70]],
    [260,  [null, null, 0.95, 0.90, 0.85, 0.81, 0.78, 0.75, 0.72, 0.70]],
    [280,  [null, null, 0.96, 0.90, 0.85, 0.81, 0.78, 0.75, 0.72, 0.70]],
    [300,  [null, null, 0.96, 0.90, 0.85, 0.81, 0.78, 0.75, 0.72, 0.70]],
    [350,  [null, null, 0.96, 0.90, 0.86, 0.82, 0.78, 0.75, 0.72, 0.70]],
    [400,  [null, null, 0.96, 0.91, 0.86, 0.82, 0.78, 0.75, 0.72, 0.70]],
    [500,  [null, null, 0.96, 0.92, 0.86, 0.82, 0.78, 0.75, 0.73, 0.70]],
    [600,  [null, null, 0.97, 0.92, 0.87, 0.82, 0.79, 0.75, 0.73, 0.70]],
    [800,  [null, null, null, 0.95, 0.88, 0.83, 0.79, 0.76, 0.73, 0.70]],
    [1000, [null, null, null, 0.96, 0.89, 0.84, 0.79, 0.76, 0.73, 0.71]],
    [1250, [null, null, null, 0.97, 0.91, 0.85, 0.80, 0.77, 0.74, 0.71]],
    [1500, [null, null, null, 1.00, 0.93, 0.86, 0.81, 0.77, 0.74, 0.71]],
    [1750, [null, null, null, null, 0.94, 0.86, 0.81, 0.77, 0.73, 0.70]],
    [2000, [null, null, null, null, 0.95, 0.86, 0.80, 0.76, 0.72, 0.69]],
    [2500, [null, null, null, null, 0.95, 0.85, 0.78, 0.73, 0.69, 0.66]],
    [3000, [null, null, null, null, 1.00, 0.82, 0.74, 0.69, 0.65, 0.62]]
  ];

  /**
   * Computes pressure- and temperature-dependent API 520 Part I Table 9 superheat factor K_sh
   * via 2D interpolation with exact saturation boundary anchor (T_sat(P), K_sh = 1.0).
   */
  function calcSteamKshApi520(P1_psia, T1_F) {
    const p = Number(P1_psia);
    const t = Number(T1_F);
    const tSatF = steamSatTempF(p);
    const superheatF = Math.max(0, t - tSatF);

    if (t <= tSatF + 0.5) {
      return {
        Ksh: 1.0,
        TsatF: tSatF,
        TsatC: Units.fToC(tSatF),
        T1_F: t,
        superheatF: 0,
        superheatC: 0,
        outOfRange: false,
        warning: ''
      };
    }

    const pMin = API_520_KSH_TABLE[0][0];
    const pMax = API_520_KSH_TABLE[API_520_KSH_TABLE.length - 1][0];
    const tMax = API_520_KSH_TEMPS_F[API_520_KSH_TEMPS_F.length - 1];
    const outOfRange = p < pMin || p > pMax || t > tMax;
    const pClamped = Math.max(pMin, Math.min(pMax, p));
    const tClamped = Math.min(tMax, t);

    // Helper: interpolate K_sh along temperature for a single pressure row, anchored at (T_sat(P_row), 1.0)
    const interpRow = (row) => {
      const pRow = row[0];
      const vals = row[1];
      const tSatRow = steamSatTempF(pRow);
      if (tClamped <= tSatRow) return 1.0;
      const pts = [[tSatRow, 1.0]];
      for (let j = 0; j < API_520_KSH_TEMPS_F.length; j++) {
        if (vals[j] !== null && API_520_KSH_TEMPS_F[j] > tSatRow + 0.25) {
          pts.push([API_520_KSH_TEMPS_F[j], vals[j]]);
        }
      }
      if (tClamped >= pts[pts.length - 1][0]) return pts[pts.length - 1][1];
      for (let k = 0; k < pts.length - 1; k++) {
        const [t0, v0] = pts[k];
        const [t1, v1] = pts[k + 1];
        if (tClamped >= t0 && tClamped <= t1) {
          const frac = (t1 > t0) ? (tClamped - t0) / (t1 - t0) : 0;
          return v0 + frac * (v1 - v0);
        }
      }
      return 1.0;
    };

    // Bracket pressure rows
    let idxLo = 0;
    let idxHi = API_520_KSH_TABLE.length - 1;
    for (let i = 0; i < API_520_KSH_TABLE.length - 1; i++) {
      if (pClamped >= API_520_KSH_TABLE[i][0] && pClamped <= API_520_KSH_TABLE[i + 1][0]) {
        idxLo = i;
        idxHi = i + 1;
        break;
      }
    }

    const rowLo = API_520_KSH_TABLE[idxLo];
    const rowHi = API_520_KSH_TABLE[idxHi];
    const kLo = interpRow(rowLo);
    const kHi = interpRow(rowHi);
    const pFrac = rowHi[0] > rowLo[0] ? (pClamped - rowLo[0]) / (rowHi[0] - rowLo[0]) : 0;
    const Ksh = Math.max(0.55, Math.min(1.0, kLo + pFrac * (kHi - kLo)));

    return {
      Ksh,
      TsatF: tSatF,
      TsatC: Units.fToC(tSatF),
      T1_F: t,
      superheatF,
      superheatC: superheatF / 1.8,
      outOfRange,
      warning: outOfRange
        ? `Steam condition (${p.toFixed(0)} psia, ${t.toFixed(0)} °F) is outside API 520 Table 9 range (15–3000 psia, ≤ 1200 °F); K_sh clamped to boundary — verify with real-gas / ASME steam nozzle calculation.`
        : ''
    };
  }

  /**
   * Default API 520 Part I effective discharge coefficient Kd by fluid phase
   */
  function defaultApiKd(fluidPhase) {
    if (fluidPhase === 'liquid') return 0.65;
    if (fluidPhase === 'twophase') return 0.85;
    return 0.975;
  }

  /**
   * Master API 520 Part I Orifice Sizing Function
   * Strictly validates physical inputs (no silent clamping) and supports:
   *   - Standard API 526 effective areas OR Vendor-Rated actual orifice areas + editable Kd
   *   - 3% ASME Section I, 10%, 16%, 21%, and custom overpressure %
   *   - Operating vs. Set pressure safety & seat-tightness warnings
   *   - Steam critical-point (> 3,200 psia) validity warning
   *   - SI and USC step-by-step equation trace formatting
   */
  function sizeOrificeApi520(input) {
    const {
      fluidPhase = 'gas',          // 'gas', 'liquid', 'steam', 'twophase'
      unitSystem = 'SI',           // 'SI' or 'USC' (controls step-by-step trace formatting)
      flowRateKgHr = 18500,        // Required relief mass flow W (kg/h)
      operatingPressureBarg,       // Optional normal operating pressure (barg) for simmer/overpressure check
      setPressureBarg = 18.0,      // PSV Set Pressure (barg)
      overpressurePct = 10.0,      // Allowed overpressure % (3%, 10%, 16%, 21%, or custom)
      superimposedBackBarg = 1.2,  // Variable superimposed backpressure (barg)
      superimposedBackConstBarg = 0.0, // Constant superimposed backpressure (barg; compensated in CDTP for conventional PSVs)
      builtUpBackBarg = 0.6,       // Built-up backpressure (barg)
      atmPressureBara = 1.01325,   // Barometric pressure (bara)
      relievingTempC = 65.0,       // Relieving temperature T1 (°C)
      valveType = 'conventional',  // 'conventional', 'bellows', 'pilot'
      ruptureDiscUpstream = false, // Kc = 0.9 if true, 1.0 if false
      autoKb = true,
      manualKb = 1.0,
      kdOverride = null,           // Optional user/vendor-certified Kd override (0 < Kd <= 1)
      sizingBasis = 'api526',      // 'api526' (effective area) or 'vendor' (actual area)
      vendorActualAreaMm2 = null,  // Vendor-certified actual orifice area (mm²) when sizingBasis === 'vendor'
      vendorModel = '',            // Optional vendor valve model / orifice tag
      // Fluid Properties
      mw = 20.5,                   // Molecular weight (kg/kmol = lb/lbmol)
      k = 1.27,                    // Cp/Cv ratio at relieving conditions
      z = 0.91,                    // Compressibility factor Z
      rhoLiqKgM3 = 820.0,          // Liquid density or two-phase inlet mixture density ρ₀ (kg/m³)
      viscCp = 1.2,                // Dynamic viscosity (cP / mPa·s)
      steamSuperheatC,             // Optional explicit superheat (°C above Tsat); omit/null to derive from relievingTempC
      // Two-Phase Leung Omega inputs
      omegaParam = 0.65            // Leung Omega parameter ω
    } = input || {};

    const usc = unitSystem === 'USC';
    const kdDefault = defaultApiKd(fluidPhase);
    const hasKdOverride = kdOverride !== null && kdOverride !== undefined && kdOverride !== '';
    const hasExplicitSh = steamSuperheatC !== undefined && steamSuperheatC !== null && steamSuperheatC !== '';

    const makeInvalidOrifice = () => ({
      letter: 'INVALID',
      areaIn2: 0,
      areaMm2: 0,
      inletOutFlange: 'N/A',
      dOrificeMm: 0,
      exceedsSingleValve: false,
      numValvesRequired: 0,
      utilizationPct: 0,
      marginPct: 0
    });

    // -----------------------------------------------------------------------
    // 0. STRICT INPUT VALIDATION (NO SILENT CLAMPING OR FALLBACKS)
    // -----------------------------------------------------------------------
    const validationErrors = [];
    const checkNum = (val) => val !== '' && val !== null && val !== undefined && Number.isFinite(Number(val));
    const addErr = (field, code, message) => validationErrors.push({ field, code, message });

    if (!checkNum(flowRateKgHr) || Number(flowRateKgHr) <= 0) {
      addErr('inpFlowRate', 'INVALID_FLOW', 'Required relief flow rate (W) must be a positive number (> 0).');
    }
    if (!checkNum(setPressureBarg) || Number(setPressureBarg) <= 0) {
      addErr('inpSetPressure', 'INVALID_SET_PRESSURE', 'PSV set pressure (P_set) must be > 0.');
    }
    if (!checkNum(overpressurePct) || Number(overpressurePct) <= 0 || Number(overpressurePct) > 100) {
      addErr('inpOverpressurePct', 'INVALID_OVERPRESSURE', 'Allowed overpressure must be between 0% and 100% (e.g., 3%, 10%, 16%, 21%).');
    }
    if (!checkNum(atmPressureBara) || Number(atmPressureBara) <= 0) {
      addErr('inpAtmPressure', 'INVALID_ATM_PRESSURE', 'Atmospheric pressure (P_atm) must be > 0.');
    }
    if (!checkNum(superimposedBackBarg) || Number(superimposedBackBarg) < 0) {
      addErr('inpSuperBack', 'INVALID_BACKPRESSURE', 'Variable superimposed backpressure (P_bs,var) must be ≥ 0.');
    }
    if (!checkNum(superimposedBackConstBarg) || Number(superimposedBackConstBarg) < 0) {
      addErr('inpSuperBackConst', 'INVALID_BACKPRESSURE', 'Constant superimposed backpressure (P_bs,const) must be ≥ 0.');
    }
    if (valveType === 'conventional' && checkNum(superimposedBackConstBarg) && checkNum(setPressureBarg) && Number(setPressureBarg) > 0 && Number(superimposedBackConstBarg) >= Number(setPressureBarg)) {
      addErr('inpSuperBackConst', 'INVALID_CDTP', 'Constant superimposed backpressure (P_bs,const) equals or exceeds P_set — conventional PSV CDTP would be ≤ 0.');
    }
    if (!checkNum(builtUpBackBarg) || Number(builtUpBackBarg) < 0) {
      addErr('inpBuiltUpBack', 'INVALID_BACKPRESSURE', 'Built-up backpressure (P_bu) must be ≥ 0.');
    }
    if (!checkNum(relievingTempC) || Units.cToK(Number(relievingTempC)) <= 0) {
      addErr('inpRelievingTemp', 'INVALID_TEMPERATURE', 'Relieving temperature (T₁) must be above absolute zero (−273.15 °C / −459.67 °F).');
    }
    if (hasKdOverride && (!checkNum(kdOverride) || Number(kdOverride) <= 0 || Number(kdOverride) > 1.0)) {
      addErr('inpKdOverride', 'INVALID_KD', 'Discharge coefficient Kd must be in (0, 1.0].');
    }
    if (!autoKb && (!checkNum(manualKb) || Number(manualKb) <= 0 || Number(manualKb) > 1.0)) {
      addErr('inpManualKb', 'INVALID_KB', 'Manual backpressure factor Kb/Kw must be in (0, 1.0].');
    }
    if (sizingBasis === 'vendor' && (!checkNum(vendorActualAreaMm2) || Number(vendorActualAreaMm2) <= 0)) {
      addErr('inpVendorArea', 'INVALID_VENDOR_AREA', 'Vendor-rated actual orifice area must be > 0.');
    }
    if (fluidPhase === 'gas') {
      if (!checkNum(mw) || Number(mw) <= 0) {
        addErr('inpMw', 'INVALID_MW', 'Gas molecular weight (M) must be > 0.');
      }
      if (!checkNum(k) || Number(k) <= 1.0) {
        addErr('inpK', 'INVALID_K', 'Specific heat ratio (k = Cp/Cv) must be strictly > 1.0.');
      }
      if (!checkNum(z) || Number(z) <= 0) {
        addErr('inpZ', 'INVALID_Z', 'Compressibility factor (Z) must be > 0.');
      }
    } else if (fluidPhase === 'liquid') {
      if (!checkNum(rhoLiqKgM3) || Number(rhoLiqKgM3) <= 0) {
        addErr('inpRhoLiq', 'INVALID_DENSITY', 'Liquid density (ρ) / specific gravity (SG) must be > 0.');
      }
      if (!checkNum(viscCp) || Number(viscCp) <= 0) {
        addErr('inpVisc', 'INVALID_VISCOSITY', 'Liquid dynamic viscosity (μ) must be > 0 cP.');
      }
    } else if (fluidPhase === 'steam') {
      if (hasExplicitSh && (!checkNum(steamSuperheatC) || Number(steamSuperheatC) < 0)) {
        addErr('inpSteamSh', 'INVALID_SUPERHEAT', 'Steam superheat (ΔT_sh) must be ≥ 0.');
      }
    } else {
      if (!checkNum(omegaParam) || Number(omegaParam) <= 0) {
        addErr('inpOmega', 'INVALID_OMEGA', 'Leung omega parameter (ω) must be > 0.');
      }
      if (!checkNum(rhoLiqKgM3) || Number(rhoLiqKgM3) <= 0) {
        addErr('inpRhoLiq', 'INVALID_DENSITY', 'Two-phase inlet mixture density (ρ₀) must be > 0.');
      }
    }

    const rawSet = checkNum(setPressureBarg) ? Number(setPressureBarg) : 0;
    const rawOpPct = checkNum(overpressurePct) ? Number(overpressurePct) : 0;
    const rawAtm = checkNum(atmPressureBara) ? Number(atmPressureBara) : 1.01325;
    const rawBs = checkNum(superimposedBackBarg) ? Number(superimposedBackBarg) : 0;
    const rawBsConst = checkNum(superimposedBackConstBarg) ? Number(superimposedBackConstBarg) : 0;
    const rawBu = checkNum(builtUpBackBarg) ? Number(builtUpBackBarg) : 0;
    const rawT1C = checkNum(relievingTempC) ? Number(relievingTempC) : NaN;
    const rawW = checkNum(flowRateKgHr) ? Number(flowRateKgHr) : NaN;
    const Kc = ruptureDiscUpstream ? 0.90 : 1.00;
    const Kd = hasKdOverride && checkNum(kdOverride) ? Number(kdOverride) : kdDefault;

    if (validationErrors.length > 0) {
      const p1BargSafe = rawSet > 0 ? rawSet * (1 + Math.max(0, rawOpPct) / 100) : 0;
      const p1BaraSafe = Math.max(0, p1BargSafe + Math.max(0, rawAtm));
      const pBackSafe = Math.max(0, rawBs + rawBsConst + rawBu);
      const pVarBuiltSafe = Math.max(0, rawBs + rawBu);
      const p2BaraSafe = Math.max(0, pBackSafe + Math.max(0, rawAtm));
      const cdtpSafe = valveType === 'conventional' ? Math.max(0, rawSet - rawBsConst) : rawSet;
      const reasonText = validationErrors.map(e => e.message).join(' ');
      return {
        isValid: false,
        invalidCode: validationErrors[0].code,
        invalidReason: reasonText,
        validationErrors,
        fluidPhase,
        sizingBasis,
        vendorModel: String(vendorModel || ''),
        vendorActualAreaMm2: checkNum(vendorActualAreaMm2) ? Number(vendorActualAreaMm2) : null,
        W_kgHr: Number.isFinite(rawW) ? rawW : 0,
        W_lbHr: Number.isFinite(rawW) ? Units.kgHrToLbHr(rawW) : 0,
        P_setBarg: rawSet,
        P_setPsig: Units.barToPsi(rawSet),
        cdtpBarg: cdtpSafe,
        cdtpPsig: Units.barToPsi(cdtpSafe),
        overpressurePct: rawOpPct,
        P1_barg: p1BargSafe,
        P1_bara: p1BaraSafe,
        P1_kPaa: p1BaraSafe * 100,
        P1_psia: Units.barToPsi(p1BaraSafe),
        P_backConstBarg: rawBsConst,
        P_backVarBarg: rawBs,
        P_backVarPlusBuiltBarg: pVarBuiltSafe,
        P_backBarg: pBackSafe,
        P2_bara: p2BaraSafe,
        P2_kPaa: p2BaraSafe * 100,
        P2_psia: Units.barToPsi(p2BaraSafe),
        backpressurePctOfSet: rawSet > 0 ? (pBackSafe / rawSet) * 100 : 0,
        varPlusBuiltBackPctOfSet: rawSet > 0 ? (pVarBuiltSafe / rawSet) * 100 : 0,
        absBackpressureRatio: p1BaraSafe > 0 ? p2BaraSafe / p1BaraSafe : 0,
        T1_C: rawT1C,
        T1_K: Number.isFinite(rawT1C) ? Units.cToK(rawT1C) : NaN,
        T1_F: Number.isFinite(rawT1C) ? Units.cToF(rawT1C) : NaN,
        T1_R: Number.isFinite(rawT1C) ? Units.cToR(rawT1C) : NaN,
        Tsat_C: null,
        Tsat_F: null,
        steamSuperheatUsedC: 0,
        Kd,
        kdDefault,
        kdIsCustom: hasKdOverride && Math.abs(Kd - kdDefault) > 1e-6,
        Kb: 1.0,
        Kc,
        Kv: null,
        Ksh: 1.0,
        Kn: 1.0,
        C_SI: 0,
        C_USC: 0,
        F2: 0,
        Pcf_bara: 0,
        Pcf_psia: 0,
        omegaUsed: null,
        eta_c: null,
        G_star: null,
        G_kg_s_m2: null,
        flowRegime: 'INVALID INPUT — CHECK FIELDS',
        reqAreaMm2: null,
        reqAreaIn2: null,
        selectedOrifice: makeInvalidOrifice(),
        ratedCapacityKgHr: 0,
        ratedCapacityLbHr: 0,
        steps: [
          {
            title: '1. Input Domain Validation — REJECTED',
            formula: 'All thermodynamic & process inputs must be finite and strictly within physical limits (no silent clamping).',
            substitution: validationErrors.map(e => e.message).join(' • '),
            result: 'INVALID INPUT — correct the highlighted field(s); no orifice selected.'
          }
        ],
        warnings: validationErrors.map(e => e.message)
      };
    }

    const W_kgHr = Number(flowRateKgHr);
    const W_lbHr = Units.kgHrToLbHr(W_kgHr);
    const P_setBarg = Number(setPressureBarg);
    const P_setPsig = Units.barToPsi(P_setBarg);
    const opFrac = Number(overpressurePct) / 100.0;
    const P_atmBara = Number(atmPressureBara);
    const P_atmPsia = Units.barToPsi(P_atmBara);

    // Relieving Pressure P1 (absolute)
    const P1_barg = P_setBarg * (1.0 + opFrac);
    const P1_bara = P1_barg + P_atmBara;
    const P1_kPaa = P1_bara * 100.0;
    const P1_psia = Units.barToPsi(P1_bara);

    // Total Backpressure P2 (Constant Superimposed + Variable Superimposed + Built-Up)
    const P_backConstBarg = Number(superimposedBackConstBarg);
    const P_backVarBarg = Number(superimposedBackBarg);
    const P_backVarPlusBuiltBarg = P_backVarBarg + Number(builtUpBackBarg);
    const P_backBarg = P_backConstBarg + P_backVarPlusBuiltBarg;
    const P_backPsig = Units.barToPsi(P_backBarg);
    const P2_bara = P_backBarg + P_atmBara;
    const P2_kPaa = P2_bara * 100.0;
    const P2_psia = Units.barToPsi(P2_bara);

    const backpressurePctOfSet = (P_backBarg / P_setBarg) * 100.0;
    const varPlusBuiltBackPctOfSet = (P_backVarPlusBuiltBarg / P_setBarg) * 100.0;
    const cdtpBarg = valveType === 'conventional' ? Math.max(0, P_setBarg - P_backConstBarg) : P_setBarg;
    const cdtpPsig = Units.barToPsi(cdtpBarg);
    const absBackpressureRatio = P2_bara / P1_bara;

    // Temperature
    const T1_C = Number(relievingTempC);
    const T1_K = Units.cToK(T1_C);
    const T1_F = Units.cToF(T1_C);
    const T1_R = Units.cToR(T1_C);

    let isValid = true;
    let invalidCode = '';
    let invalidReason = '';
    let Kb = 1.0;
    let Kv = 1.0;
    let Ksh = 1.0;
    let Kn = 1.0;
    let Tsat_C = null;
    let Tsat_F = null;
    let steamSuperheatUsedC = 0;
    let C_SI = 0;
    let C_USC = 0;
    let F2 = 0;
    let Pcf_bara = 0;
    let Pcf_psia = 0;
    let omegaUsed = null;
    let eta_c = null;
    let G_star = null;
    let G_kg_s_m2 = null;
    let flowRegime = 'CRITICAL (CHOKED)';
    let reqAreaMm2 = 0;
    let reqAreaIn2 = 0;
    let ratedCapacityKgHr = 0;
    let steps = [];
    let warnings = [];

    // Operating pressure vs. Set pressure safety & seat-tightness check (API 520 Part I)
    if (checkNum(operatingPressureBarg)) {
      const opBarg = Number(operatingPressureBarg);
      const opRatioPct = (opBarg / P_setBarg) * 100.0;
      const opDisp = usc ? `${Units.barToPsi(opBarg).toFixed(1)} psig` : `${opBarg.toFixed(2)} barg`;
      const setDisp = usc ? `${P_setPsig.toFixed(1)} psig` : `${P_setBarg.toFixed(2)} barg`;
      if (opBarg >= P_setBarg) {
        warnings.push(
          `Normal operating pressure (${opDisp}) equals or exceeds PSV set pressure (${setDisp}) — valve will lift continuously during normal operation.`
        );
      } else if ((valveType === 'conventional' || valveType === 'bellows') && opRatioPct > 90.0) {
        warnings.push(
          `Operating pressure (${opDisp}) is ${opRatioPct.toFixed(1)}% of set pressure (> 90% API 520 guideline for spring-loaded PSVs) — risk of simmer and seat leakage; consider soft seats or a pilot-operated PRV.`
        );
      } else if (valveType === 'pilot' && opRatioPct > 95.0) {
        warnings.push(
          `Operating pressure (${opDisp}) is ${opRatioPct.toFixed(1)}% of set pressure (> 95%) — verify pilot valve seat-tightness margin with the manufacturer.`
        );
      }
    }

    // Check backpressure vs valve type suitability (API 520 Part I §5.3.3.1):
    // Conventional PSV allowable overpressure limit applies to Built-Up + Variable Superimposed ONLY;
    // Constant Superimposed is compensated by reducing the bench spring setting (CDTP = P_set − P_bs,const).
    if (valveType === 'conventional' && varPlusBuiltBackPctOfSet > Number(overpressurePct)) {
      warnings.push(
        `Built-up + variable superimposed backpressure (${varPlusBuiltBackPctOfSet.toFixed(1)}% of P_set; total ${backpressurePctOfSet.toFixed(1)}%) exceeds allowable limit (${Number(overpressurePct).toFixed(1)}%) for a Conventional PSV per API 520 §5.3.3.1. Switch to Balanced Bellows or Pilot-Operated.`
      );
    } else if (valveType === 'bellows' && backpressurePctOfSet > 50.0) {
      warnings.push(
        `Total backpressure (${backpressurePctOfSet.toFixed(1)}% of P_set) exceeds 50% limit for Balanced Bellows PSV. Switch to Pilot-Operated.`
      );
    }

    const fmtP1Text = usc
      ? `P₁ = ${P_setPsig.toFixed(1)} × (1 + ${(opFrac * 100).toFixed(1).replace(/\.0$/, '')}%) + ${P_atmPsia.toFixed(2)} = ${P1_psia.toFixed(1)} psia (${P1_bara.toFixed(3)} bara)`
      : `P₁ = ${P_setBarg.toFixed(2)} × (1 + ${(opFrac * 100).toFixed(1).replace(/\.0$/, '')}%) + ${P_atmBara.toFixed(3)} = ${P1_bara.toFixed(3)} bara (${P1_kPaa.toFixed(1)} kPaa / ${P1_psia.toFixed(1)} psia)`;

    // -----------------------------------------------------------------------
    // CASE 1: GAS / VAPOR SERVICE (API 520 Part I §5.6)
    // -----------------------------------------------------------------------
    if (fluidPhase === 'gas') {
      const K = Number(k);
      const MW = Number(mw);
      const Z = Number(z);

      // Critical Flow Nozzle Pressure Pcf (API 520 Eq. 1)
      const critRatio = Math.pow(2.0 / (K + 1.0), K / (K - 1.0));
      Pcf_bara = P1_bara * critRatio;
      Pcf_psia = P1_psia * critRatio;

      // Gas expansion coefficient C:
      const kTerm = Math.sqrt(K * Math.pow(2.0 / (K + 1.0), (K + 1.0) / (K - 1.0)));
      C_USC = 520.0 * kTerm;
      C_SI = 0.03948 * kTerm;

      if (!(P1_bara > P2_bara)) {
        isValid = false;
        invalidCode = 'DP_NON_POSITIVE';
        invalidReason = usc
          ? `Invalid differential pressure (ΔP = ${(P1_psia - P2_psia).toFixed(1)} psi ≤ 0): total backpressure P₂ (${P2_psia.toFixed(1)} psia) equals or exceeds relieving pressure P₁ (${P1_psia.toFixed(1)} psia).`
          : `Invalid differential pressure (ΔP = ${(P1_bara - P2_bara).toFixed(2)} bar ≤ 0): total backpressure P₂ (${P2_bara.toFixed(2)} bara) equals or exceeds relieving pressure P₁ (${P1_bara.toFixed(2)} bara).`;
        warnings.unshift(invalidReason);
        flowRegime = 'INVALID — ΔP ≤ 0 (P₂ ≥ P₁)';
        reqAreaMm2 = null;
        reqAreaIn2 = null;
        steps = [
          {
            title: '1. Differential Pressure Validation — REJECTED',
            formula: 'ΔP = P₁ − P₂ > 0 required for forward relief',
            substitution: usc
              ? `P₁ = ${P1_psia.toFixed(2)} psia, P₂ = ${P2_psia.toFixed(2)} psia → ΔP = ${(P1_psia - P2_psia).toFixed(2)} psi`
              : `P₁ = ${P1_bara.toFixed(3)} bara, P₂ = ${P2_bara.toFixed(3)} bara → ΔP = ${(P1_bara - P2_bara).toFixed(3)} bar`,
            result: 'INVALID: P₂ ≥ P₁ — forward gas relief is not possible; reduce backpressure or raise set pressure.'
          }
        ];
      } else {
        const isCritical = P2_bara <= Pcf_bara;
        flowRegime = isCritical ? 'CRITICAL (CHOKED) FLOW' : 'SUBCRITICAL FLOW';

        if (isCritical) {
          Kb = autoKb ? computeBackpressureFactor(valveType, P_backBarg / P_setBarg, overpressurePct, 'gas') : Number(manualKb);
          // API 520 Eq. 3 (SI): A (mm²) = W / (C_SI * Kd * P1_kPaa * Kb * Kc) * sqrt((T1_K * Z) / MW)
          reqAreaMm2 = (W_kgHr / (C_SI * Kd * P1_kPaa * Kb * Kc)) * Math.sqrt((T1_K * Z) / MW);
          reqAreaIn2 = Units.mm2ToIn2(reqAreaMm2);

          steps = usc ? [
            {
              title: '1. Relieving & Backpressure Conditions',
              formula: 'P₁ = P_set × (1 + OP%) + P_atm   |   P₂ = P_back + P_atm',
              substitution: fmtP1Text,
              result: `P₁ = ${P1_psia.toFixed(2)} psia, P₂ = ${P2_psia.toFixed(2)} psia (P₂/P₁ = ${absBackpressureRatio.toFixed(3)})`
            },
            {
              title: '2. Critical Flow Pressure Ratio Check (API 520 Eq. 1)',
              formula: 'P_cf = P₁ × [ 2 / (k + 1) ]^(k / (k - 1))',
              substitution: `P_cf = ${P1_psia.toFixed(2)} × [ 2 / (${K.toFixed(3)} + 1) ]^(${K.toFixed(3)} / ${(K - 1).toFixed(3)}) = ${P1_psia.toFixed(2)} × ${critRatio.toFixed(4)}`,
              result: `P_cf = ${Pcf_psia.toFixed(2)} psia (${Pcf_bara.toFixed(3)} bara) ≥ P₂ (${P2_psia.toFixed(2)} psia) → CRITICAL FLOW`
            },
            {
              title: '3. Gas Constant C & Correction Factors (Kd, Kb, Kc)',
              formula: 'C_USC = 520 × √[ k × (2/(k+1))^((k+1)/(k-1)) ]',
              substitution: `C_USC = 520 × ${kTerm.toFixed(4)} = ${C_USC.toFixed(2)}   (C_SI = ${C_SI.toFixed(5)})`,
              result: `C = ${C_USC.toFixed(2)}, Kd = ${Kd.toFixed(3)}, Kb = ${Kb.toFixed(3)}, Kc = ${Kc.toFixed(2)}`
            },
            {
              title: '4. Required Effective Orifice Area A (API 520 Part I §5.6.3.1.1 — USC)',
              formula: 'A (in²) = [ W / (C × Kd × P₁ × Kb × Kc) ] × √[ (T₁ × Z) / M ]',
              substitution: `A (in²) = [ ${W_lbHr.toFixed(1)} / (${C_USC.toFixed(2)} × ${Kd.toFixed(3)} × ${P1_psia.toFixed(2)} × ${Kb.toFixed(3)} × ${Kc.toFixed(2)}) ] × √[ (${T1_R.toFixed(2)} °R × ${Z.toFixed(3)}) / ${MW.toFixed(2)} ]`,
              result: `A_req = ${reqAreaIn2.toFixed(4)} in² (${reqAreaMm2.toFixed(1)} mm²)`
            }
          ] : [
            {
              title: '1. Relieving & Backpressure Conditions',
              formula: 'P₁ = P_set × (1 + OP%) + P_atm   |   P₂ = P_back + P_atm',
              substitution: fmtP1Text,
              result: `P₁ = ${P1_bara.toFixed(3)} bara, P₂ = ${P2_bara.toFixed(3)} bara (P₂/P₁ = ${absBackpressureRatio.toFixed(3)})`
            },
            {
              title: '2. Critical Flow Pressure Ratio Check (API 520 Eq. 1)',
              formula: 'P_cf = P₁ × [ 2 / (k + 1) ]^(k / (k - 1))',
              substitution: `P_cf = ${P1_bara.toFixed(3)} × [ 2 / (${K.toFixed(3)} + 1) ]^(${K.toFixed(3)} / ${(K - 1).toFixed(3)}) = ${P1_bara.toFixed(3)} × ${critRatio.toFixed(4)}`,
              result: `P_cf = ${Pcf_bara.toFixed(3)} bara (${Pcf_psia.toFixed(1)} psia) ≥ P₂ (${P2_bara.toFixed(3)} bara) → CRITICAL FLOW`
            },
            {
              title: '3. Gas Constant C & Correction Factors (Kd, Kb, Kc)',
              formula: 'C_SI = 0.03948 × √[ k × (2/(k+1))^((k+1)/(k-1)) ]   (C_USC = 520 × ...)',
              substitution: `C_SI = 0.03948 × ${kTerm.toFixed(4)} = ${C_SI.toFixed(5)}   |   C_USC = ${C_USC.toFixed(2)}`,
              result: `C_SI = ${C_SI.toFixed(5)} (C_USC = ${C_USC.toFixed(1)}), Kd = ${Kd.toFixed(3)}, Kb = ${Kb.toFixed(3)}, Kc = ${Kc.toFixed(2)}`
            },
            {
              title: '4. Required Effective Orifice Area A (API 520 Part I §5.6.3.1.1)',
              formula: 'A = [ W / (C × Kd × P₁ × Kb × Kc) ] × √[ (T₁ × Z) / M ]',
              substitution: `A (mm²) = [ ${W_kgHr.toFixed(1)} / (${C_SI.toFixed(5)} × ${Kd.toFixed(3)} × ${P1_kPaa.toFixed(1)} × ${Kb.toFixed(3)} × ${Kc.toFixed(2)}) ] × √[ (${T1_K.toFixed(2)} × ${Z.toFixed(3)}) / ${MW.toFixed(2)} ]`,
              result: `A_req = ${reqAreaMm2.toFixed(1)} mm² (${reqAreaIn2.toFixed(4)} in²)`
            }
          ];
        } else {
          // Subcritical Gas/Vapor Flow (API 520 Part I §5.6.3.2)
          const r = P2_bara / P1_bara;
          F2 = Math.sqrt((K / (K - 1.0)) * Math.pow(r, 2.0 / K) * ((1.0 - Math.pow(r, (K - 1.0) / K)) / (1.0 - r)));
          Kb = 1.0;
          const dP_kPa = P1_kPaa - P2_kPaa;
          const dP_psi = P1_psia - P2_psia;
          reqAreaMm2 = ((17.9 * W_kgHr) / (F2 * Kd * Kc)) * Math.sqrt((Z * T1_K) / (MW * P1_kPaa * dP_kPa));
          reqAreaIn2 = Units.mm2ToIn2(reqAreaMm2);

          steps = usc ? [
            {
              title: '1. Relieving & Backpressure Conditions',
              formula: 'P₁ = P_set × (1 + OP%) + P_atm   |   P₂ = P_back + P_atm',
              substitution: `P₁ = ${P1_psia.toFixed(2)} psia, P₂ = ${P2_psia.toFixed(2)} psia, ΔP = ${dP_psi.toFixed(2)} psi`,
              result: `r = P₂ / P₁ = ${r.toFixed(4)}`
            },
            {
              title: '2. Critical Pressure Check & Subcritical Coefficient F₂ (API 520 Eq. 14)',
              formula: 'F₂ = √{ [k/(k-1)] × r^(2/k) × [1 - r^((k-1)/k)] / [1 - r] }',
              substitution: `P_cf = ${Pcf_psia.toFixed(2)} psia < P₂ (${P2_psia.toFixed(2)} psia) → SUBCRITICAL. F₂ evaluated at r = ${r.toFixed(4)}, k = ${K.toFixed(3)}`,
              result: `F₂ = ${F2.toFixed(4)}, Kd = ${Kd.toFixed(3)}, Kc = ${Kc.toFixed(2)}`
            },
            {
              title: '3. Subcritical Required Orifice Area A (API 520 Eq. 11 — USC)',
              formula: 'A (in²) = [ W / (735 × F₂ × Kd × Kc) ] × √[ (Z × T₁) / (M × P₁ × (P₁ - P₂)) ]',
              substitution: `A (in²) = [ ${W_lbHr.toFixed(1)} / (735 × ${F2.toFixed(4)} × ${Kd.toFixed(3)} × ${Kc.toFixed(2)}) ] × √[ (${Z.toFixed(3)} × ${T1_R.toFixed(1)} °R) / (${MW.toFixed(2)} × ${P1_psia.toFixed(1)} × ${dP_psi.toFixed(1)}) ]`,
              result: `A_req = ${reqAreaIn2.toFixed(4)} in² (${reqAreaMm2.toFixed(1)} mm²)`
            }
          ] : [
            {
              title: '1. Relieving & Backpressure Conditions',
              formula: 'P₁ = P_set × (1 + OP%) + P_atm   |   P₂ = P_back + P_atm',
              substitution: `P₁ = ${P1_bara.toFixed(3)} bara (${P1_kPaa.toFixed(1)} kPaa), P₂ = ${P2_bara.toFixed(3)} bara (${P2_kPaa.toFixed(1)} kPaa)`,
              result: `r = P₂ / P₁ = ${r.toFixed(4)}`
            },
            {
              title: '2. Critical Pressure Check & Subcritical Coefficient F₂ (API 520 Eq. 14)',
              formula: 'F₂ = √{ [k/(k-1)] × r^(2/k) × [1 - r^((k-1)/k)] / [1 - r] }',
              substitution: `P_cf = ${Pcf_bara.toFixed(3)} bara < P₂ (${P2_bara.toFixed(3)} bara) → SUBCRITICAL. F₂ evaluated at r = ${r.toFixed(4)}, k = ${K.toFixed(3)}`,
              result: `F₂ = ${F2.toFixed(4)}, Kd = ${Kd.toFixed(3)}, Kc = ${Kc.toFixed(2)}`
            },
            {
              title: '3. Subcritical Required Orifice Area A (API 520 Eq. 11)',
              formula: 'A = [ 17.9 × W / (F₂ × Kd × Kc) ] × √[ (Z × T₁) / (M × P₁ × (P₁ - P₂)) ]',
              substitution: `A (mm²) = [ 17.9 × ${W_kgHr.toFixed(1)} / (${F2.toFixed(4)} × ${Kd.toFixed(3)} × ${Kc.toFixed(2)}) ] × √[ (${Z} × ${T1_K.toFixed(1)}) / (${MW} × ${P1_kPaa.toFixed(1)} × ${dP_kPa.toFixed(1)}) ]`,
              result: `A_req = ${reqAreaMm2.toFixed(1)} mm² (${reqAreaIn2.toFixed(4)} in²)`
            }
          ];
        }
      }
    }

    // -----------------------------------------------------------------------
    // CASE 2: LIQUID SERVICE WITH ITERATIVE VISCOSITY CORRECTION Kv (API 520 §5.8)
    // -----------------------------------------------------------------------
    else if (fluidPhase === 'liquid') {
      const rho = Number(rhoLiqKgM3);
      const SG = rho / 999.0;
      const muCp = Number(viscCp);
      const Q_m3Hr = W_kgHr / rho;
      const Q_Lmin = (Q_m3Hr * 1000.0) / 60.0;
      const Q_gpm = Units.m3HrToGpm(Q_m3Hr);

      const dP_bar = P1_barg - P_backBarg;
      const dP_psi = Units.barToPsi(dP_bar);
      if (!(dP_bar > 0)) {
        isValid = false;
        invalidCode = 'DP_NON_POSITIVE';
        invalidReason = usc
          ? `Invalid liquid differential pressure (ΔP = ${dP_psi.toFixed(1)} psi ≤ 0): total backpressure P₂ (${P_backPsig.toFixed(1)} psig) equals or exceeds relieving pressure P₁ (${Units.barToPsi(P1_barg).toFixed(1)} psig). Forward liquid relief is physically impossible.`
          : `Invalid liquid differential pressure (ΔP = ${dP_bar.toFixed(2)} bar ≤ 0): total backpressure P₂ (${P_backBarg.toFixed(2)} barg) equals or exceeds relieving pressure P₁ (${P1_barg.toFixed(2)} barg). Forward liquid relief is physically impossible.`;
        warnings.unshift(invalidReason);
        flowRegime = 'INVALID — ΔP ≤ 0 (P₂ ≥ P₁)';
        Kv = null;
        reqAreaMm2 = null;
        reqAreaIn2 = null;
        steps = [
          {
            title: '1. Differential Pressure Validation — REJECTED (API 520 §5.8)',
            formula: 'ΔP = P₁ − P₂ > 0 required for liquid PSV sizing',
            substitution: usc
              ? `P₁ = ${Units.barToPsi(P1_barg).toFixed(1)} psig, P₂ = ${P_backPsig.toFixed(1)} psig → ΔP = ${dP_psi.toFixed(1)} psi`
              : `P₁ = ${P1_barg.toFixed(2)} barg, P₂ = ${P_backBarg.toFixed(2)} barg → ΔP = ${dP_bar.toFixed(2)} bar`,
            result: 'INVALID: ΔP ≤ 0 — sizing rejected (no artificial minimum ΔP applied). Lower backpressure or raise set pressure.'
          }
        ];
      } else {
        const dP_kPa = dP_bar * 100.0;

        const pbRatioGauge = P_backBarg / P_setBarg;
        const Kw = autoKb ? computeBackpressureFactor(valveType, pbRatioGauge, overpressurePct, 'liquid') : Number(manualKb);
        Kb = Kw;

        const A_prelimMm2 = ((11.78 * Q_Lmin) / (Kd * Kw * Kc * 1.0)) * Math.sqrt(SG / dP_kPa);
        const A_prelimIn2 = Units.mm2ToIn2(A_prelimMm2);

        // API 520 §5.8.3: compute Re using the effective area of the selected standard orifice (or vendor actual area),
        // derive Kv, recompute A = A_prelim / Kv, and repeat until the orifice selection is stable.
        const kvFromRe = (re) => Math.max(0.30, Math.min(1.0,
          1.0 / (0.9935 + (2.878 / Math.pow(re, 0.5)) + (342.75 / Math.pow(re, 1.5)))));
        let trialOrificeIn2 = (sizingBasis === 'vendor' && checkNum(vendorActualAreaMm2) && Number(vendorActualAreaMm2) > 0)
          ? Units.mm2ToIn2(Number(vendorActualAreaMm2))
          : selectApi526Orifice(A_prelimMm2).areaIn2;
        let Re = 0;
        for (let iter = 0; iter < 10; iter++) {
          Re = (Q_gpm * 2800.0 * SG) / (muCp * Math.sqrt(Math.max(0.01, trialOrificeIn2)));
          Kv = kvFromRe(Re);
          if (sizingBasis === 'vendor') break;
          const nextIn2 = selectApi526Orifice(A_prelimMm2 / Kv).areaIn2;
          if (nextIn2 === trialOrificeIn2) break;
          trialOrificeIn2 = nextIn2;
        }

        reqAreaMm2 = A_prelimMm2 / Kv;
        reqAreaIn2 = Units.mm2ToIn2(reqAreaMm2);
        flowRegime = Re < 2000 ? `LAMINAR / VISCOUS LIQUID (Re = ${Re.toFixed(0)})` : `TURBULENT LIQUID (Re = ${Re.toFixed(0)})`;

        steps = usc ? [
          {
            title: '1. Volumetric Flow Rate & Differential Pressure (ΔP)',
            formula: 'Q = W / ρ   |   ΔP = P₁ − P₂',
            substitution: `Q = ${Q_gpm.toFixed(1)} US gpm (${Q_m3Hr.toFixed(2)} m³/h, W = ${W_lbHr.toFixed(0)} lb/hr), SG = ${SG.toFixed(3)}`,
            result: `ΔP = ${Units.barToPsi(P1_barg).toFixed(1)} − ${P_backPsig.toFixed(1)} = ${dP_psi.toFixed(1)} psi (${dP_bar.toFixed(2)} bar)`
          },
          {
            title: '2. Preliminary Non-Viscous Area A_prelim (Kv = 1.0, API 520 Eq. 33 — USC)',
            formula: 'A_prelim (in²) = [ Q(gpm) / (38 × Kd × Kw × Kc × 1.0) ] × √(G / ΔP_psi)',
            substitution: `A_prelim = [ ${Q_gpm.toFixed(1)} / (38 × ${Kd.toFixed(3)} × ${Kw.toFixed(3)} × ${Kc.toFixed(2)} × 1.0) ] × √(${SG.toFixed(3)} / ${dP_psi.toFixed(1)})`,
            result: `A_prelim = ${A_prelimIn2.toFixed(4)} in² (${A_prelimMm2.toFixed(1)} mm²)`
          },
          {
            title: '3. Reynolds Number & Viscosity Correction Factor Kv (API 520 Eq. 35 & 36)',
            formula: 'Re = [ Q(gpm) × 2800 × G ] / [ μ(cP) × √A_in² ]   |   Kv = [ 0.9935 + 2.878/√Re + 342.75/Re^1.5 ]⁻¹',
            substitution: `Re = [ ${Q_gpm.toFixed(1)} × 2800 × ${SG.toFixed(3)} ] / [ ${muCp.toFixed(2)} × √${trialOrificeIn2.toFixed(3)} ] = ${Re.toFixed(0)}`,
            result: `Re = ${Re.toFixed(0)}, Kv = ${Kv.toFixed(4)}`
          },
          {
            title: '4. Final Viscosity-Corrected Orifice Area A_req',
            formula: 'A_req = A_prelim / Kv',
            substitution: `A_req = ${A_prelimIn2.toFixed(4)} / ${Kv.toFixed(4)}`,
            result: `A_req = ${reqAreaIn2.toFixed(4)} in² (${reqAreaMm2.toFixed(1)} mm²)`
          }
        ] : [
          {
            title: '1. Volumetric Flow Rate & Differential Pressure (ΔP)',
            formula: 'Q = W / ρ   |   ΔP = P₁ - P₂',
            substitution: `Q = ${W_kgHr.toFixed(1)} / ${rho.toFixed(1)} = ${Q_m3Hr.toFixed(2)} m³/h (${Q_Lmin.toFixed(1)} L/min / ${Q_gpm.toFixed(1)} US gpm), SG = ${SG.toFixed(3)}`,
            result: `ΔP = ${P1_barg.toFixed(2)} - ${P_backBarg.toFixed(2)} = ${dP_bar.toFixed(2)} bar (${dP_kPa.toFixed(1)} kPa / ${dP_psi.toFixed(1)} psi)`
          },
          {
            title: '2. Preliminary Non-Viscous Area A_prelim (Kv = 1.0, API 520 Eq. 33)',
            formula: 'A_prelim (mm²) = [ 11.78 × Q(L/min) / (Kd × Kw × Kc × 1.0) ] × √(G / ΔP_kPa)',
            substitution: `A_prelim = [ 11.78 × ${Q_Lmin.toFixed(1)} / (${Kd.toFixed(3)} × ${Kw.toFixed(3)} × ${Kc.toFixed(2)} × 1.0) ] × √(${SG.toFixed(3)} / ${dP_kPa.toFixed(1)})`,
            result: `A_prelim = ${A_prelimMm2.toFixed(1)} mm² (${A_prelimIn2.toFixed(4)} in²)`
          },
          {
            title: '3. Reynolds Number & Viscosity Correction Factor Kv (API 520 Eq. 35 & 36)',
            formula: 'Re = [ Q(gpm) × 2800 × G ] / [ μ(cP) × √A_in² ]   |   Kv = [ 0.9935 + 2.878/√Re + 342.75/Re^1.5 ]⁻¹',
            substitution: `Re = [ ${Q_gpm.toFixed(1)} × 2800 × ${SG.toFixed(3)} ] / [ ${muCp.toFixed(2)} × √${trialOrificeIn2.toFixed(3)} (selected std. orifice, iterated) ] = ${Re.toFixed(0)}`,
            result: `Re = ${Re.toFixed(0)}, Kv = ${Kv.toFixed(4)}`
          },
          {
            title: '4. Final Viscosity-Corrected Orifice Area A_req',
            formula: 'A_req = A_prelim / Kv',
            substitution: `A_req = ${A_prelimMm2.toFixed(1)} / ${Kv.toFixed(4)}`,
            result: `A_req = ${reqAreaMm2.toFixed(1)} mm² (${reqAreaIn2.toFixed(4)} in²)`
          }
        ];
      }
    }

    // -----------------------------------------------------------------------
    // CASE 3: STEAM SERVICE (API 520 Part I §5.7 — Napier Equation + Table 9 Ksh)
    // -----------------------------------------------------------------------
    else if (fluidPhase === 'steam') {
      if (!(P1_bara > P2_bara)) {
        isValid = false;
        invalidCode = 'DP_NON_POSITIVE';
        invalidReason = usc
          ? `Invalid steam differential pressure (ΔP = ${(P1_psia - P2_psia).toFixed(1)} psi ≤ 0): total backpressure P₂ (${P2_psia.toFixed(1)} psia) equals or exceeds relieving pressure P₁ (${P1_psia.toFixed(1)} psia).`
          : `Invalid steam differential pressure (ΔP = ${(P1_bara - P2_bara).toFixed(2)} bar ≤ 0): total backpressure P₂ (${P2_bara.toFixed(2)} bara) equals or exceeds relieving pressure P₁ (${P1_bara.toFixed(2)} bara).`;
        warnings.unshift(invalidReason);
        flowRegime = 'INVALID — ΔP ≤ 0 (P₂ ≥ P₁)';
        reqAreaMm2 = null;
        reqAreaIn2 = null;
        steps = [
          {
            title: '1. Differential Pressure Validation — REJECTED (API 520 §5.7)',
            formula: 'ΔP = P₁ − P₂ > 0 required for steam PSV sizing',
            substitution: usc
              ? `P₁ = ${P1_psia.toFixed(1)} psia, P₂ = ${P2_psia.toFixed(1)} psia → ΔP = ${(P1_psia - P2_psia).toFixed(1)} psi`
              : `P₁ = ${P1_bara.toFixed(3)} bara, P₂ = ${P2_bara.toFixed(3)} bara → ΔP = ${(P1_bara - P2_bara).toFixed(3)} bar`,
            result: 'INVALID: P₂ ≥ P₁ — forward steam relief is not possible; lower backpressure or raise set pressure.'
          }
        ];
      } else {
        Kb = autoKb ? computeBackpressureFactor(valveType, P_backBarg / P_setBarg, overpressurePct, 'gas') : Number(manualKb);

        if (P1_psia > 3200.0) {
          warnings.push(
            `Steam relieving pressure (${P1_psia.toFixed(0)} psia / ${P1_bara.toFixed(1)} bara) exceeds ~3,200 psia (220.6 bara), where the API 520 §5.7 Napier / Kn correlation ceases to apply near steam's critical point (3,200.1 psia). Verify with a real-gas / IAPWS-IF97 nozzle model.`
          );
        }

        if (P1_psia > 1500.0) {
          Kn = (0.1906 * P1_psia - 1000.0) / (0.2292 * P1_psia - 1061.0);
        } else {
          Kn = 1.0;
        }

        Tsat_C = steamSatTempC(P1_bara);
        Tsat_F = Units.cToF(Tsat_C);
        const T_eval_C = hasExplicitSh ? (Tsat_C + Number(steamSuperheatC)) : T1_C;
        const T_eval_F = Units.cToF(T_eval_C);
        const kshInfo = calcSteamKshApi520(P1_psia, T_eval_F);
        Ksh = kshInfo.Ksh;
        steamSuperheatUsedC = kshInfo.superheatC;
        if (kshInfo.warning) warnings.push(kshInfo.warning);

        reqAreaMm2 = (190.5 * W_kgHr) / (P1_kPaa * Kd * Kb * Kc * Kn * Ksh);
        reqAreaIn2 = Units.mm2ToIn2(reqAreaMm2);
        flowRegime = steamSuperheatUsedC > 0.5
          ? (usc
            ? `SUPERHEATED STEAM (T₁=${T_eval_F.toFixed(0)} °F, ΔT_sh=${(steamSuperheatUsedC * 1.8).toFixed(0)} °F)`
            : `SUPERHEATED STEAM (T₁=${T_eval_C.toFixed(0)} °C, ΔT_sh=${steamSuperheatUsedC.toFixed(0)} °C)`)
          : 'SATURATED DRY STEAM';

        steps = usc ? [
          {
            title: '1. Steam Relieving Pressure P₁ & Saturation Temperature T_sat(P₁)',
            formula: 'P₁ = P_set × (1 + OP%) + P_atm   |   T_sat(P₁) per IAPWS-IF97',
            substitution: fmtP1Text,
            result: `P₁ = ${P1_psia.toFixed(1)} psia (${P1_kPaa.toFixed(1)} kPaa) · T_sat = ${Tsat_F.toFixed(1)} °F (${Tsat_C.toFixed(1)} °C)`
          },
          {
            title: '2. Napier (Kn) & API 520 Table 9 Superheat Factor (Ksh)',
            formula: 'Kn = 1.0 (P₁ ≤ 1500 psia) else (0.1906·P₁ − 1000)/(0.2292·P₁ − 1061) [valid ≤ 3200 psia]   |   Ksh = f(P₁, T₁) API 520 Table 9',
            substitution: `Table 9 interpolated at P₁ = ${P1_psia.toFixed(1)} psia, T₁ = ${T_eval_F.toFixed(1)} °F (ΔT_sh = ${(steamSuperheatUsedC * 1.8).toFixed(1)} °F)`,
            result: `Kn = ${Kn.toFixed(4)}, Ksh = ${Ksh.toFixed(4)}, Kd = ${Kd.toFixed(3)}, Kb = ${Kb.toFixed(3)}, Kc = ${Kc.toFixed(2)}`
          },
          {
            title: '3. Required Steam Orifice Area A (API 520 Eq. 28 — USC)',
            formula: 'A (in²) = W / (51.5 × P₁_psia × Kd × Kb × Kc × Kn × Ksh)',
            substitution: `A = ${W_lbHr.toFixed(1)} / (51.5 × ${P1_psia.toFixed(1)} × ${Kd.toFixed(3)} × ${Kb.toFixed(3)} × ${Kc.toFixed(2)} × ${Kn.toFixed(4)} × ${Ksh.toFixed(4)})`,
            result: `A_req = ${reqAreaIn2.toFixed(4)} in² (${reqAreaMm2.toFixed(1)} mm²)`
          }
        ] : [
          {
            title: '1. Steam Relieving Pressure P₁ & Saturation Temperature T_sat(P₁)',
            formula: 'P₁ = P_set × (1 + OP%) + P_atm   |   T_sat(P₁) per IAPWS-IF97',
            substitution: fmtP1Text,
            result: `P₁ = ${P1_kPaa.toFixed(1)} kPaa (${P1_psia.toFixed(1)} psia) · T_sat = ${Tsat_C.toFixed(1)} °C (${Tsat_F.toFixed(1)} °F)`
          },
          {
            title: '2. Napier (Kn) & API 520 Table 9 Superheat Factor (Ksh)',
            formula: 'Kn = 1.0 (P₁ ≤ 1500 psia) else (0.1906·P₁ − 1000)/(0.2292·P₁ − 1061) [valid ≤ 3200 psia]   |   Ksh = f(P₁, T₁) API 520 Table 9',
            substitution: `Table 9 interpolated at P₁ = ${P1_psia.toFixed(1)} psia, T₁ = ${T_eval_F.toFixed(1)} °F (${T_eval_C.toFixed(1)} °C, ΔT_sh = ${steamSuperheatUsedC.toFixed(1)} °C)`,
            result: `Kn = ${Kn.toFixed(4)}, Ksh = ${Ksh.toFixed(4)}, Kd = ${Kd.toFixed(3)}, Kb = ${Kb.toFixed(3)}, Kc = ${Kc.toFixed(2)}`
          },
          {
            title: '3. Required Steam Orifice Area A (API 520 Eq. 28)',
            formula: 'A (mm²) = (190.5 × W) / (P₁_kPaa × Kd × Kb × Kc × Kn × Ksh)',
            substitution: `A = (190.5 × ${W_kgHr.toFixed(1)}) / (${P1_kPaa.toFixed(1)} × ${Kd.toFixed(3)} × ${Kb.toFixed(3)} × ${Kc.toFixed(2)} × ${Kn.toFixed(4)} × ${Ksh.toFixed(4)})`,
            result: `A_req = ${reqAreaMm2.toFixed(1)} mm² (${reqAreaIn2.toFixed(4)} in²)`
          }
        ];
      }
    }

    // -----------------------------------------------------------------------
    // CASE 4: TWO-PHASE / FLASHING LIQUID (API 520 Part I Annex C — Leung Omega Method)
    // -----------------------------------------------------------------------
    else {
      Kb = autoKb ? computeBackpressureFactor(valveType, P_backBarg / P_setBarg, overpressurePct, 'gas') : Number(manualKb);
      const omega = Number(omegaParam);
      omegaUsed = omega;
      const rho0 = Number(rhoLiqKgM3);
      const v0 = 1.0 / rho0;

      eta_c = Math.max(
        0.35,
        Math.min(
          0.95,
          Math.pow(
            1.0 + (1.0446 - 0.0093431 * Math.sqrt(omega)) * Math.pow(omega, -0.56261),
            -0.70356 + 0.014685 * Math.log(omega)
          )
        )
      );
      Pcf_bara = P1_bara * eta_c;
      Pcf_psia = P1_psia * eta_c;

      if (!(P1_bara > P2_bara)) {
        isValid = false;
        invalidCode = 'DP_NON_POSITIVE';
        invalidReason = usc
          ? `Invalid two-phase differential pressure (ΔP = ${(P1_psia - P2_psia).toFixed(1)} psi ≤ 0): total backpressure P₂ (${P2_psia.toFixed(1)} psia) equals or exceeds relieving pressure P₁ (${P1_psia.toFixed(1)} psia).`
          : `Invalid two-phase differential pressure (ΔP = ${(P1_bara - P2_bara).toFixed(2)} bar ≤ 0): total backpressure P₂ (${P2_bara.toFixed(2)} bara) equals or exceeds relieving pressure P₁ (${P1_bara.toFixed(2)} bara).`;
        warnings.unshift(invalidReason);
        flowRegime = 'INVALID — ΔP ≤ 0 (P₂ ≥ P₁)';
        reqAreaMm2 = null;
        reqAreaIn2 = null;
        steps = [
          {
            title: '1. Differential Pressure Validation — REJECTED',
            formula: 'ΔP = P₁ − P₂ > 0 required for two-phase relief',
            substitution: usc
              ? `P₁ = ${P1_psia.toFixed(1)} psia, P₂ = ${P2_psia.toFixed(1)} psia → ΔP = ${(P1_psia - P2_psia).toFixed(1)} psi`
              : `P₁ = ${P1_bara.toFixed(3)} bara, P₂ = ${P2_bara.toFixed(3)} bara → ΔP = ${(P1_bara - P2_bara).toFixed(3)} bar`,
            result: 'INVALID: P₂ ≥ P₁ — forward two-phase relief is not possible; reduce backpressure or raise set pressure.'
          }
        ];
      } else {
        const eta_a = P2_bara / P1_bara;
        const isChoked = eta_a <= eta_c;
        const eta = isChoked ? eta_c : eta_a;
        flowRegime = isChoked ? `TWO-PHASE CHOKED FLASHING (ω = ${omega.toFixed(2)})` : `TWO-PHASE SUBCRITICAL (ω = ${omega.toFixed(2)})`;

        const numTerm = Math.max(1e-9, -2.0 * (omega * Math.log(eta) + (omega - 1.0) * (1.0 - eta)));
        const denTerm = omega * (1.0 / eta - 1.0) + 1.0;
        G_star = Math.sqrt(numTerm) / denTerm;

        const P1_Pa = P1_bara * 1e5;
        G_kg_s_m2 = G_star * Math.sqrt(P1_Pa / v0);
        const G_lb_s_ft2 = G_kg_s_m2 * 0.20481614;

        reqAreaMm2 = (W_kgHr * 1000.0) / (3.6 * Kd * Kb * Kc * G_kg_s_m2);
        reqAreaIn2 = Units.mm2ToIn2(reqAreaMm2);

        steps = usc ? [
          {
            title: '1. Leung Omega Parameter (ω) & Critical Pressure Ratio (η_c)',
            formula: 'η_c = f(ω) per API 520 Part I Annex C   |   P_cf = η_c × P₁',
            substitution: `ω = ${omega.toFixed(3)} → η_c = ${eta_c.toFixed(4)}, P₁ = ${P1_psia.toFixed(1)} psia`,
            result: `P_cf = ${Pcf_psia.toFixed(1)} psia (${isChoked ? 'Choked Two-Phase Flow' : 'Subcritical Two-Phase Flow'})`
          },
          {
            title: '2. Dimensionless & Physical Mass Flux (G*, G)',
            formula: 'G* = √{ -2·[ω·ln(η) + (ω - 1)·(1 - η)] } / [ ω·(1/η - 1) + 1 ]   |   G = G* × √(P₁ · ρ₀ · g_c)',
            substitution: `G* = ${G_star.toFixed(4)} at η = ${eta.toFixed(4)}, ρ₀ = ${Units.kgm3ToLbft3(rho0).toFixed(2)} lb/ft³ (${rho0.toFixed(1)} kg/m³)`,
            result: `G = ${G_lb_s_ft2.toFixed(1)} lb/(s·ft²) (${G_kg_s_m2.toFixed(1)} kg/(s·m²))`
          },
          {
            title: '3. Required Two-Phase Orifice Area A (API 520 Annex C — USC)',
            formula: 'A (in²) = (0.04 × W_lb/hr) / (Kd × Kb × Kc × G_lb/(s·ft²))',
            substitution: `A = (0.04 × ${W_lbHr.toFixed(1)}) / (${Kd.toFixed(3)} × ${Kb.toFixed(3)} × ${Kc.toFixed(2)} × ${G_lb_s_ft2.toFixed(1)})`,
            result: `A_req = ${reqAreaIn2.toFixed(4)} in² (${reqAreaMm2.toFixed(1)} mm²)`
          }
        ] : [
          {
            title: '1. Leung Omega Parameter (ω) & Critical Pressure Ratio (η_c)',
            formula: 'η_c = f(ω) per API 520 Part I Annex C   |   P_cf = η_c × P₁',
            substitution: `ω = ${omega.toFixed(3)} → η_c = ${eta_c.toFixed(4)}, P₁ = ${P1_bara.toFixed(3)} bara`,
            result: `P_cf = ${Pcf_bara.toFixed(3)} bara (${isChoked ? 'Choked Two-Phase Flow' : 'Subcritical Two-Phase Flow'})`
          },
          {
            title: '2. Dimensionless & Physical Mass Flux (G*, G)',
            formula: 'G* = √{ -2·[ω·ln(η) + (ω - 1)·(1 - η)] } / [ ω·(1/η - 1) + 1 ]   |   G = G* × √(P₁ × ρ₀)',
            substitution: `G* = ${G_star.toFixed(4)} at η = ${eta.toFixed(4)}, ρ₀ = ${rho0.toFixed(1)} kg/m³`,
            result: `G = ${G_kg_s_m2.toFixed(1)} kg/(s·m²)`
          },
          {
            title: '3. Required Two-Phase Orifice Area A (API 520 Annex C)',
            formula: 'A (mm²) = (W × 1000) / (3.6 × Kd × Kb × Kc × G)',
            substitution: `A = (${W_kgHr.toFixed(1)} × 1000) / (3.6 × ${Kd.toFixed(3)} × ${Kb.toFixed(3)} × ${Kc.toFixed(2)} × ${G_kg_s_m2.toFixed(1)})`,
            result: `A_req = ${reqAreaMm2.toFixed(1)} mm² (${reqAreaIn2.toFixed(4)} in²)`
          }
        ];
      }
    }

    let selectedOrifice;
    if (!isValid) {
      selectedOrifice = makeInvalidOrifice();
    } else if (sizingBasis === 'vendor' && checkNum(vendorActualAreaMm2) && Number(vendorActualAreaMm2) > 0) {
      const aActMm2 = Number(vendorActualAreaMm2);
      const aActIn2 = Units.mm2ToIn2(aActMm2);
      const utilPct = (reqAreaMm2 / aActMm2) * 100.0;
      selectedOrifice = {
        letter: String(vendorModel || '').trim() || 'VENDOR',
        areaMm2: aActMm2,
        areaIn2: aActIn2,
        inletOutFlange: 'Vendor Certified Actual Area',
        dOrificeMm: Number((2 * Math.sqrt(aActMm2 / Math.PI)).toFixed(2)),
        exceedsSingleValve: aActMm2 < reqAreaMm2,
        numValvesRequired: aActMm2 < reqAreaMm2 ? Math.ceil(reqAreaMm2 / aActMm2) : 1,
        utilizationPct: utilPct,
        marginPct: 100.0 - utilPct,
        isVendorRated: true
      };
      if (aActMm2 < reqAreaMm2) {
        warnings.push(
          `Vendor actual area (${usc ? `${aActIn2.toFixed(4)} in²` : `${aActMm2.toFixed(1)} mm²`}) is SMALLER than required area (${usc ? `${reqAreaIn2.toFixed(4)} in²` : `${reqAreaMm2.toFixed(1)} mm²`}) — UNDERSIZED (${utilPct.toFixed(1)}% utilization). Select a larger orifice or parallel valves.`
        );
      }
    } else {
      selectedOrifice = selectApi526Orifice(reqAreaMm2);
    }

    const areaRatio = isValid && reqAreaMm2 > 0 ? selectedOrifice.areaMm2 / reqAreaMm2 : 0;
    ratedCapacityKgHr = isValid ? W_kgHr * areaRatio : 0;

    return {
      isValid,
      invalidCode,
      invalidReason,
      validationErrors,
      fluidPhase,
      sizingBasis,
      vendorModel: String(vendorModel || ''),
      vendorActualAreaMm2: checkNum(vendorActualAreaMm2) ? Number(vendorActualAreaMm2) : null,
      W_kgHr,
      W_lbHr,
      P_setBarg,
      P_setPsig,
      cdtpBarg,
      cdtpPsig,
      overpressurePct: Number(overpressurePct),
      P1_barg,
      P1_bara,
      P1_kPaa,
      P1_psia,
      P_backConstBarg,
      P_backVarBarg,
      P_backVarPlusBuiltBarg,
      P_backBarg,
      P2_bara,
      P2_kPaa,
      P2_psia,
      backpressurePctOfSet,
      varPlusBuiltBackPctOfSet,
      absBackpressureRatio,
      T1_C,
      T1_K,
      T1_F,
      T1_R,
      Tsat_C,
      Tsat_F,
      steamSuperheatUsedC,
      Kd,
      kdDefault,
      kdIsCustom: hasKdOverride && Math.abs(Kd - kdDefault) > 1e-6,
      Kb,
      Kc,
      Kv,
      Ksh,
      Kn,
      C_SI,
      C_USC,
      F2,
      Pcf_bara,
      Pcf_psia,
      omegaUsed,
      eta_c,
      G_star,
      G_kg_s_m2,
      flowRegime,
      reqAreaMm2,
      reqAreaIn2,
      selectedOrifice,
      ratedCapacityKgHr,
      ratedCapacityLbHr: Units.kgHrToLbHr(ratedCapacityKgHr),
      steps,
      warnings
    };
  }

  // =========================================================================
  // 5. API 520 PART II INLET & OUTLET LINE SIZING ENGINE
  // =========================================================================

  function calcDarcyFrictionFactor(Re, relRoughness) {
    const re = Math.max(10, Number(Re));
    const epsD = Math.max(1e-7, Number(relRoughness));
    if (re < 2100) {
      return 64.0 / re;
    }
    const A = Math.pow(
      2.457 * Math.log(1.0 / (Math.pow(7.0 / re, 0.9) + 0.27 * epsD)),
      16.0
    );
    const B = Math.pow(37530.0 / re, 16.0);
    const f = 8.0 * Math.pow(Math.pow(8.0 / re, 12.0) + 1.0 / Math.pow(A + B, 1.5), 1.0 / 12.0);
    return f;
  }

  function computeSinglePipeHydraulics({
    flowKgHr,
    idMm,
    lengthM,
    roughnessMm,
    sumK,
    elevChangeM = 0,
    rhoKgM3,
    viscCp,
    isGas,
    mw = 20.5,
    k = 1.27,
    z = 0.91,
    tempK = 338.15
  }) {
    const D_m = Math.max(0.005, Number(idMm) / 1000.0);
    const areaPipeM2 = (Math.PI / 4.0) * D_m * D_m;
    const W_kgS = Math.max(1e-5, Number(flowKgHr) / 3600.0);
    const rho = Math.max(0.1, Number(rhoKgM3));
    const muPaS = Math.max(1e-6, Number(viscCp) * 1e-3);

    const velocityMS = W_kgS / (rho * areaPipeM2);
    const Re = (rho * velocityMS * D_m) / muPaS;
    const relRoughness = (Number(roughnessMm) / 1000.0) / D_m;
    const fDarcy = calcDarcyFrictionFactor(Re, relRoughness);

    const K_pipe = fDarcy * (Math.max(0, Number(lengthM)) / D_m);
    const K_total = K_pipe + Math.max(0, Number(sumK));

    const dP_fricPa = K_total * 0.5 * rho * velocityMS * velocityMS;
    const dP_elevPa = !isGas ? rho * 9.80665 * Number(elevChangeM) : 0;
    const dP_totalBar = Math.max(0, (dP_fricPa + dP_elevPa) / 1e5);

    let sonicVelMS = 1400.0;
    if (isGas) {
      const R_spec = 8314.46 / Math.max(2, Number(mw));
      sonicVelMS = Math.sqrt(Math.max(1.01, Number(k)) * Math.max(0.1, Number(z)) * R_spec * tempK);
    }
    const machNumber = velocityMS / sonicVelMS;

    return {
      idMm: Number(idMm),
      areaPipeM2,
      velocityMS,
      velocityFtS: Units.mToFt(velocityMS),
      Re,
      fDarcy,
      K_pipe,
      K_fittings: Number(sumK),
      K_total,
      dP_fricBar: dP_fricPa / 1e5,
      dP_elevBar: dP_elevPa / 1e5,
      dP_totalBar,
      dP_totalPsi: Units.barToPsi(dP_totalBar),
      sonicVelMS,
      machNumber
    };
  }

  function calcLineHydraulicsApi520Part2(sizingResult, lineParams) {
    const {
      flowBasis = 'rated',
      roughnessMm = 0.0457,
      inletNps = '3"',
      inletSch = 'Sch 40',
      inletLengthM = 2.5,
      inletElevM = 0.5,
      inletFittingsK = 1.15,
      outletNps = '4"',
      outletSch = 'Sch 40',
      outletLengthM = 18.0,
      outletFittingsK = 2.40,
      superimposedBackBarg = 1.2,
      superimposedBackConstBarg = 0.0,
      valveType = 'conventional',
      mw = 20.5,
      k = 1.27,
      z = 0.91,
      rhoLiqKgM3 = 820.0,
      viscCp = 0.015
    } = lineParams;

    const sizingInvalid = sizingResult.isValid === false;
    const inletSchNorm = normalizePipeSchedule(inletSch);
    const outletSchNorm = normalizePipeSchedule(outletSch);
    const safePsetBarg = (Number.isFinite(sizingResult.P_setBarg) && sizingResult.P_setBarg > 0) ? sizingResult.P_setBarg : 1.0;
    const safeW = (Number.isFinite(sizingResult.W_kgHr) && sizingResult.W_kgHr > 0) ? sizingResult.W_kgHr : 1.0;
    const W_evalKgHr = sizingInvalid
      ? safeW
      : (flowBasis === 'rated' ? sizingResult.ratedCapacityKgHr : safeW);
    const phase = sizingResult.fluidPhase;
    // Gas & steam are treated as compressible single-phase vapor. Two-phase uses the
    // user-supplied homogeneous mixture density (rhoLiqKgM3) and is treated as incompressible.
    const isGas = phase === 'gas' || phase === 'steam';
    const T1_K = (Number.isFinite(sizingResult.T1_K) && sizingResult.T1_K > 1) ? sizingResult.T1_K : 300.0;
    const P_atmBara = (Number.isFinite(sizingResult.P1_bara) && Number.isFinite(sizingResult.P1_barg) && (sizingResult.P1_bara - sizingResult.P1_barg) > 0)
      ? (sizingResult.P1_bara - sizingResult.P1_barg)
      : 1.01325;
    const R_UNIV = 8314.46;
    const Zg = (Number.isFinite(Number(z)) && Number(z) > 0) ? Math.max(0.1, Number(z)) : 0.90;
    const Kg = (Number.isFinite(Number(k)) && Number(k) > 1.0) ? Math.max(1.01, Number(k)) : 1.25;
    const Mg = (Number.isFinite(Number(mw)) && Number(mw) > 0) ? Math.max(2, Number(mw)) : 20.0;
    const safeP1Bara = (Number.isFinite(sizingResult.P1_bara) && sizingResult.P1_bara > 0.1) ? sizingResult.P1_bara : (safePsetBarg + P_atmBara);
    const gasDensity = (pBara) => (Math.max(0.1, pBara) * 1e5 * Mg) / (Zg * R_UNIV * T1_K);

    let rhoInletKgM3 = (Number.isFinite(Number(rhoLiqKgM3)) && Number(rhoLiqKgM3) > 0) ? Number(rhoLiqKgM3) : 800.0;
    if (isGas) {
      rhoInletKgM3 = gasDensity(safeP1Bara);
    }

    const inletPipeObj = PIPE_SCHEDULES.find(p => p.nps === inletNps) || PIPE_SCHEDULES[3];
    const inletIdMm = getPipeIdMm(inletPipeObj, inletSchNorm);

    const inletHyd = computeSinglePipeHydraulics({
      flowKgHr: W_evalKgHr,
      idMm: inletIdMm,
      lengthM: inletLengthM,
      roughnessMm,
      sumK: inletFittingsK,
      elevChangeM: inletElevM,
      rhoKgM3: rhoInletKgM3,
      viscCp: (Number.isFinite(Number(viscCp)) && Number(viscCp) > 0) ? Number(viscCp) : 0.015,
      isGas,
      mw: Mg,
      k: Kg,
      z: Zg,
      tempK: T1_K
    });

    // API 520 Part II §7.3: the 3% chatter criterion applies strictly to NON-RECOVERABLE
    // inlet losses (pipe friction + fittings/entrance/isolation valve losses), NOT recoverable static head.
    const inletNonRecovBar = inletHyd.dP_fricBar;
    const inletStaticHeadBar = inletHyd.dP_elevBar;
    const inletLossPctOfSet = (inletNonRecovBar / safePsetBarg) * 100.0;
    const inletStaticHeadPctOfSet = (inletStaticHeadBar / safePsetBarg) * 100.0;
    const inletTotalDeltaPPctOfSet = (inletHyd.dP_totalBar / safePsetBarg) * 100.0;
    const inletPasses3Pct = !sizingInvalid && inletLossPctOfSet <= 3.0;
    const inletStaticHeadNote = Math.abs(inletStaticHeadBar) > 0.001
      ? `Static elevation head (${inletStaticHeadBar.toFixed(3)} bar = ${inletStaticHeadPctOfSet.toFixed(2)}% of P_set) is recoverable and excluded from the API 520 Pt II §7.3 3% non-recoverable loss check; account for hydrostatic head in set pressure / CDTP.`
      : '';

    const inletNpsComparison = PIPE_SCHEDULES.map(pipe => {
      const id = getPipeIdMm(pipe, inletSchNorm);
      const h = computeSinglePipeHydraulics({
        flowKgHr: W_evalKgHr,
        idMm: id,
        lengthM: inletLengthM,
        roughnessMm,
        sumK: inletFittingsK,
        elevChangeM: inletElevM,
        rhoKgM3: rhoInletKgM3,
        viscCp,
        isGas,
        mw,
        k,
        z,
        tempK: T1_K
      });
      const pct = (h.dP_fricBar / safePsetBarg) * 100.0;
      return {
        nps: pipe.nps,
        idMm: id,
        velocityMS: h.velocityMS,
        dPBar: h.dP_fricBar,
        dPNonRecovBar: h.dP_fricBar,
        dPStaticBar: h.dP_elevBar,
        dPTotalBar: h.dP_totalBar,
        lossPct: pct,
        passes: pct <= 3.0
      };
    });

    const recommendedInletPipe = inletNpsComparison.find(p => p.passes) || inletNpsComparison[inletNpsComparison.length - 1];

    const outletPipeObj = PIPE_SCHEDULES.find(p => p.nps === outletNps) || PIPE_SCHEDULES[4];
    const outletIdMm = getPipeIdMm(outletPipeObj, outletSchNorm);

    // Outlet: for vapor, iterate density at the mean tailpipe pressure (P_super_total + ΔP/2), isothermal at T1.
    const safeSuperVar = (Number.isFinite(Number(superimposedBackBarg)) && Number(superimposedBackBarg) >= 0) ? Number(superimposedBackBarg) : 0;
    const safeSuperConst = (Number.isFinite(Number(superimposedBackConstBarg)) && Number(superimposedBackConstBarg) >= 0) ? Number(superimposedBackConstBarg) : 0;
    const safeSuperBack = safeSuperVar + safeSuperConst;
    const P_superBara = safeSuperBack + P_atmBara;
    let rhoOutletKgM3 = isGas ? gasDensity(P_superBara) : Number(rhoLiqKgM3);
    const runOutlet = () => computeSinglePipeHydraulics({
      flowKgHr: W_evalKgHr,
      idMm: outletIdMm,
      lengthM: outletLengthM,
      roughnessMm,
      sumK: outletFittingsK,
      elevChangeM: 0,
      rhoKgM3: rhoOutletKgM3,
      viscCp,
      isGas,
      mw,
      k,
      z,
      tempK: T1_K
    });
    let outletHyd = runOutlet();
    if (isGas) {
      for (let iter = 0; iter < 30; iter++) {
        const next = gasDensity(P_superBara + outletHyd.dP_totalBar / 2);
        const converged = Math.abs(next - rhoOutletKgM3) / rhoOutletKgM3 < 1e-5;
        rhoOutletKgM3 = next;
        outletHyd = runOutlet();
        if (converged) break;
      }
    }

    const builtUpBackBarg = outletHyd.dP_totalBar;
    const totalBackBarg = safeSuperBack + builtUpBackBarg;
    const totalBackPctOfSet = (totalBackBarg / safePsetBarg) * 100.0;
    const varPlusBuiltBackBarg = safeSuperVar + builtUpBackBarg;
    const varPlusBuiltBackPctOfSet = (varPlusBuiltBackBarg / safePsetBarg) * 100.0;

    const maxAllowedBackPct = valveType === 'conventional'
      ? Math.max(1, Number(sizingResult.overpressurePct) || 10)
      : (valveType === 'bellows' ? 50.0 : 70.0);

    // API 520 §5.3.3.1: Conventional PSV limit applies to built-up + variable superimposed only (constant superimposed is in CDTP)
    const governingBackPctForLimit = valveType === 'conventional' ? varPlusBuiltBackPctOfSet : totalBackPctOfSet;
    const outletPassesBackpressure = !sizingInvalid && governingBackPctForLimit <= maxAllowedBackPct;

    // Exit Mach at the downstream (header) end, where pressure — and density — is lowest.
    const W_kgS = W_evalKgHr / 3600.0;
    const A_out = outletHyd.areaPipeM2;
    let exitMach = 0;
    let exitVelocityMS = outletHyd.velocityMS;
    if (isGas) {
      exitVelocityMS = W_kgS / (gasDensity(P_superBara) * A_out);
      exitMach = exitVelocityMS / outletHyd.sonicVelMS;
    }
    const outletPassesMach = !isGas || exitMach <= 0.70;
    const compressibleWarning = isGas && builtUpBackBarg > 0.4 * P_superBara
      ? 'Outlet ΔP exceeds 40 % of downstream absolute pressure — verify with a compressible (isothermal/adiabatic) flow model.'
      : '';

    // API 520 Part II §4.4 reaction force, OPEN discharge to atmosphere basis:
    //   F = W·v_exit + A_exit·(P_exit − P_atm); for vapor the exit is sonic when choked.
    // Closed discharge into a flare header does not produce this steady-state thrust at the tailpipe.
    let reactionForceN = 0;
    let exitPressureBara = P_atmBara;
    if (isGas) {
      const Tstar = (2 * T1_K) / (Kg + 1);
      const vSonicExit = Math.sqrt(Kg * Zg * R_UNIV * Tstar / Mg);
      const pStarPa = (W_kgS / (A_out * vSonicExit)) * Zg * R_UNIV * Tstar / Mg;
      if (pStarPa > P_atmBara * 1e5) {
        exitPressureBara = pStarPa / 1e5;
        reactionForceN = W_kgS * vSonicExit + A_out * (pStarPa - P_atmBara * 1e5);
      } else {
        const vAtm = W_kgS / (gasDensity(P_atmBara) * A_out);
        reactionForceN = W_kgS * vAtm;
      }
    } else {
      const vLiq = W_kgS / (Math.max(1, Number(rhoLiqKgM3)) * A_out);
      reactionForceN = W_kgS * vLiq;
    }
    const reactionForceLbf = reactionForceN * 0.22480894;

    return {
      sizingInvalid,
      flowBasis,
      W_evalKgHr,
      W_evalLbHr: Units.kgHrToLbHr(W_evalKgHr),
      rhoInletKgM3,
      rhoOutletKgM3,
      inlet: {
        nps: inletNps,
        schedule: inletSchNorm,
        lengthM: Number(inletLengthM),
        elevChangeM: Number(inletElevM),
        ...inletHyd,
        dP_nonRecovBar: inletNonRecovBar,
        dP_staticHeadBar: inletStaticHeadBar,
        lossPctOfSet: inletLossPctOfSet,
        staticHeadPctOfSet: inletStaticHeadPctOfSet,
        totalDeltaPPctOfSet: inletTotalDeltaPPctOfSet,
        staticHeadNote: inletStaticHeadNote,
        passes3Pct: inletPasses3Pct,
        recommendedNps: recommendedInletPipe.nps
      },
      inletNpsComparison,
      outlet: {
        nps: outletNps,
        schedule: outletSchNorm,
        lengthM: Number(outletLengthM),
        ...outletHyd,
        superimposedBackBarg: safeSuperBack,
        superimposedBackVarBarg: safeSuperVar,
        superimposedBackConstBarg: safeSuperConst,
        builtUpBackBarg,
        varPlusBuiltBackBarg,
        varPlusBuiltBackPctOfSet,
        totalBackBarg,
        totalBackPctOfSet,
        maxAllowedBackPct,
        passesBackpressure: outletPassesBackpressure,
        passesMach: outletPassesMach,
        machNumber: exitMach,
        exitVelocityMS,
        exitPressureBara,
        compressibleWarning,
        reactionForceN,
        reactionForceKn: reactionForceN / 1000.0,
        reactionForceLbf
      }
    };
  }

  // =========================================================================
  // 6. SAMPLE EPC PROJECT TAG PRESETS (INSPIRED BY PROCESS ENGINEER RESUME)
  // =========================================================================

  const EPC_TAG_PRESETS = [
    {
      id: 'PSV-1001A',
      tagNumber: 'PSV-1001A',
      service: 'AGRU Acid Gas Absorber Overhead',
      equipmentProtected: 'C-1001 (Amine Contactor Column)',
      projectTitle: 'Fadhili Gas Plant — Acid Gas Removal Unit (AGRU)',
      clientName: 'Saudi Aramco / Samsung E&A',
      pidNumber: 'FGP-AGRU-PID-1014 Rev.2',
      governingScenarioKey: 'blocked_outlet',
      fluidPresetKey: 'acidGasAGRU',
      fluidPhase: 'gas',
      flowRateKgHr: 28450,
      setPressureBarg: 22.5,
      mawpBarg: 22.5,
      operatingPressureBarg: 19.8,
      overpressurePct: 10.0,
      superimposedBackBarg: 1.4,
      builtUpBackBarg: 0.55,
      atmPressureBara: 1.01325,
      relievingTempC: 68.0,
      valveType: 'bellows',
      ruptureDiscUpstream: false,
      mw: 38.5,
      k: 1.29,
      z: 0.88,
      rhoLiqKgM3: 780.0,
      viscCp: 0.015,
      steamSuperheatC: 0,
      omegaParam: 0.65,
      inletNps: '4"',
      inletSch: 'Sch 40',
      inletLengthM: 2.2,
      inletElevM: 0.4,
      inletFittingsK: 0.95,
      outletNps: '6"',
      outletSch: 'Sch 40',
      outletLengthM: 16.5,
      outletFittingsK: 2.10,
      scenarios: {
        fireLiquid: { orientation: 'vertical', headType: 'ellipsoidal', diameterM: 2.8, lengthM: 14.0, nllM: 3.5, elevAboveGradeM: 3.2, drainageAdequate: true, envFactorF: 0.30, latentHeatKjKg: 390 },
        fireGas: { exposedAreaM2: 68.0, normalGasTempC: 68.0, maxWallTempC: 593.0, envFactorF: 1.0 },
        blockedOutlet: { sourceType: 'upstream_header', maxInflowKgHr: 28450, creditedOutflowKgHr: 0, safetyMarginFactor: 1.0 },
        cvFailure: { fluidPhase: 'gas', ratedCv: 42.0, bypassCv: 0, upstreamPressBarg: 48.0, normalFlowCreditKgHr: 8000 },
        thermalExpansion: { heatInputKw: 180.0, alphaVPerC: 0.0005, cpLiqKjKgK: 3.75 },
        tubeRupture: { hpFluidPhase: 'gas', tubeIdMm: 15.7, hpPressureBarg: 55.0 },
        abnormalHeat: { heatSourceType: 'reboiler_steam', heaterTag: 'E-1002 Regenerator Reboiler', heatingMediumBarg: 16.0, normalDutyKw: 950.0, abnormalSurgeFactor: 1.50, creditedCondenserDutyKw: 0, latentHeatKjKg: 390 }
      }
    },
    {
      id: 'PSV-2004',
      tagNumber: 'PSV-2004',
      service: 'PP Splitter Reflux Drum Fire Relief',
      equipmentProtected: 'V-2004 (Propylene Reflux Drum)',
      projectTitle: 'Alujain PP Feed & Petrochemical Project',
      clientName: 'Alujain National Industrial Co. (LNIC)',
      pidNumber: 'ALJ-PP-PID-2042 Rev.4',
      governingScenarioKey: 'fire_liquid',
      fluidPresetKey: 'propylene',
      fluidPhase: 'gas',
      flowRateKgHr: 18787,
      setPressureBarg: 18.5,
      mawpBarg: 18.5,
      operatingPressureBarg: 15.6,
      overpressurePct: 21.0,
      superimposedBackBarg: 0.9,
      builtUpBackBarg: 0.45,
      atmPressureBara: 1.01325,
      relievingTempC: 52.0,
      valveType: 'conventional',
      ruptureDiscUpstream: false,
      mw: 42.08,
      k: 1.15,
      z: 0.82,
      rhoLiqKgM3: 514.0,
      viscCp: 0.011,
      steamSuperheatC: 0,
      omegaParam: 0.65,
      inletNps: '4"',
      inletSch: 'Sch 40',
      inletLengthM: 1.8,
      inletElevM: 0.3,
      inletFittingsK: 0.80,
      outletNps: '6"',
      outletSch: 'Sch 40',
      outletLengthM: 14.0,
      outletFittingsK: 1.90,
      scenarios: {
        fireLiquid: { orientation: 'horizontal', headType: 'ellipsoidal', diameterM: 3.2, lengthM: 12.5, nllM: 2.3, elevAboveGradeM: 2.0, drainageAdequate: true, envFactorF: 1.0, latentHeatKjKg: 338 },
        fireGas: { exposedAreaM2: 42.0, normalGasTempC: 52.0, maxWallTempC: 593.0, envFactorF: 1.0 },
        blockedOutlet: { sourceType: 'pump_compressor', maxInflowKgHr: 14200, creditedOutflowKgHr: 0, safetyMarginFactor: 1.0 },
        cvFailure: { fluidPhase: 'gas', ratedCv: 30.0, bypassCv: 0, upstreamPressBarg: 28.0, normalFlowCreditKgHr: 5200 },
        thermalExpansion: { heatInputKw: 220.0, alphaVPerC: 0.0021, cpLiqKjKgK: 2.45 },
        tubeRupture: { hpFluidPhase: 'liquid', tubeIdMm: 12.5, hpPressureBarg: 26.0 },
        abnormalHeat: { heatSourceType: 'reboiler_steam', heaterTag: 'E-2004 Splitter Reboiler (TV-2042)', heatingMediumBarg: 24.0, normalDutyKw: 920.0, abnormalSurgeFactor: 1.65, creditedCondenserDutyKw: 0, latentHeatKjKg: 338 }
      }
    },
    {
      id: 'PSV-3102',
      tagNumber: 'PSV-3102',
      service: 'Lean Amine Booster Pump Discharge',
      equipmentProtected: 'P-3102A/B Discharge Header',
      projectTitle: 'Ras Laffan Petrochemical Project (RLP2)',
      clientName: 'Chevron Phillips Chemical | Qatar',
      pidNumber: 'RLP2-UTL-PID-3108 Rev.1',
      governingScenarioKey: 'blocked_outlet',
      fluidPresetKey: 'leanAmine',
      fluidPhase: 'liquid',
      flowRateKgHr: 42500,
      setPressureBarg: 14.0,
      mawpBarg: 14.0,
      operatingPressureBarg: 11.2,
      overpressurePct: 10.0,
      superimposedBackBarg: 1.5,
      builtUpBackBarg: 0.35,
      atmPressureBara: 1.01325,
      relievingTempC: 55.0,
      valveType: 'bellows',
      ruptureDiscUpstream: false,
      mw: 32.0,
      k: 1.32,
      z: 0.95,
      rhoLiqKgM3: 1035.0,
      viscCp: 2.85,
      steamSuperheatC: 0,
      omegaParam: 0.65,
      inletNps: '3"',
      inletSch: 'Sch 40',
      inletLengthM: 1.5,
      inletElevM: 0.2,
      inletFittingsK: 0.95,
      outletNps: '4"',
      outletSch: 'Sch 40',
      outletLengthM: 12.0,
      outletFittingsK: 1.80,
      scenarios: {
        fireLiquid: { orientation: 'horizontal', headType: 'ellipsoidal', diameterM: 1.8, lengthM: 5.0, nllM: 1.2, elevAboveGradeM: 1.5, drainageAdequate: true, envFactorF: 1.0, latentHeatKjKg: 2150 },
        fireGas: { exposedAreaM2: 20.0, normalGasTempC: 55.0, maxWallTempC: 593.0, envFactorF: 1.0 },
        blockedOutlet: { sourceType: 'pump_compressor', maxInflowKgHr: 42500, creditedOutflowKgHr: 0, safetyMarginFactor: 1.0 },
        cvFailure: { fluidPhase: 'liquid', ratedCv: 35.0, bypassCv: 0, upstreamPressBarg: 22.0, normalFlowCreditKgHr: 12000 },
        thermalExpansion: { heatInputKw: 410.0, alphaVPerC: 0.00045, cpLiqKjKgK: 3.75 },
        tubeRupture: { hpFluidPhase: 'liquid', tubeIdMm: 12.5, hpPressureBarg: 24.0 },
        abnormalHeat: { heatSourceType: 'hot_oil_coil', heaterTag: 'E-3102 Amine Trim Heater', heatingMediumBarg: 18.0, normalDutyKw: 650.0, abnormalSurgeFactor: 1.40, creditedCondenserDutyKw: 0, latentHeatKjKg: 2150 }
      }
    },
    {
      id: 'PSV-4005',
      tagNumber: 'PSV-4005',
      service: 'MP Steam Header Overpressure Relief',
      equipmentProtected: 'MS-4005 Steam Letdown Header',
      projectTitle: 'Ras Laffan Utilities & Offsites (RLPP)',
      clientName: 'Chevron Phillips Chemical | Qatar',
      pidNumber: 'RLPP-STM-PID-4005 Rev.3',
      governingScenarioKey: 'cv_failure',
      fluidPresetKey: 'hpSteam',
      fluidPhase: 'steam',
      flowRateKgHr: 29800,
      setPressureBarg: 16.0,
      mawpBarg: 16.0,
      operatingPressureBarg: 13.8,
      overpressurePct: 10.0,
      superimposedBackBarg: 0.0,
      builtUpBackBarg: 0.35,
      atmPressureBara: 1.01325,
      relievingTempC: 245.0,
      valveType: 'conventional',
      ruptureDiscUpstream: false,
      mw: 18.02,
      k: 1.30,
      z: 0.94,
      rhoLiqKgM3: 958.0,
      viscCp: 0.022,
      steamSuperheatC: 41.0,
      omegaParam: 0.65,
      inletNps: '6"',
      inletSch: 'Sch 40',
      inletLengthM: 1.6,
      inletElevM: 0.3,
      inletFittingsK: 0.75,
      outletNps: '10"',
      outletSch: 'Sch 40',
      outletLengthM: 9.5,
      outletFittingsK: 1.20,
      scenarios: {
        fireLiquid: { orientation: 'horizontal', headType: 'ellipsoidal', diameterM: 1.5, lengthM: 4.5, nllM: 0.8, elevAboveGradeM: 2.0, drainageAdequate: true, envFactorF: 0.3, latentHeatKjKg: 1940 },
        fireGas: { exposedAreaM2: 24.0, normalGasTempC: 245.0, maxWallTempC: 593.0, envFactorF: 1.0 },
        blockedOutlet: { sourceType: 'upstream_header', maxInflowKgHr: 22000, creditedOutflowKgHr: 0, safetyMarginFactor: 1.0 },
        cvFailure: { fluidPhase: 'gas', ratedCv: 92.0, bypassCv: 15.0, upstreamPressBarg: 42.0, normalFlowCreditKgHr: 6400 },
        thermalExpansion: { heatInputKw: 150.0, alphaVPerC: 0.0005, cpLiqKjKgK: 4.22 },
        tubeRupture: { hpFluidPhase: 'gas', tubeIdMm: 19.0, hpPressureBarg: 42.0 },
        abnormalHeat: { heatSourceType: 'fired_heater', heaterTag: 'B-4005 Aux Steam Superheater', heatingMediumBarg: 42.0, normalDutyKw: 4800.0, abnormalSurgeFactor: 1.35, creditedCondenserDutyKw: 0, latentHeatKjKg: 1940 }
      }
    },
    {
      id: 'PSV-5010',
      tagNumber: 'PSV-5010',
      service: 'Feed/Effluent Exchanger Cold Side Shell',
      equipmentProtected: 'E-5010 Shell Side (Tube Rupture / 2-Phase)',
      projectTitle: 'Fadhili Gas Plant — Condensate Stabilization',
      clientName: 'Saudi Aramco / Samsung E&A',
      pidNumber: 'FGP-CND-PID-5010 Rev.0',
      governingScenarioKey: 'tube_rupture',
      fluidPresetKey: 'flashingCondensate',
      fluidPhase: 'twophase',
      flowRateKgHr: 36800,
      setPressureBarg: 15.0,
      mawpBarg: 15.0,
      operatingPressureBarg: 12.0,
      overpressurePct: 10.0,
      superimposedBackBarg: 1.1,
      builtUpBackBarg: 0.40,
      atmPressureBara: 1.01325,
      relievingTempC: 82.0,
      valveType: 'bellows',
      ruptureDiscUpstream: true,
      mw: 58.12,
      k: 1.12,
      z: 0.84,
      rhoLiqKgM3: 580.0,
      viscCp: 0.18,
      steamSuperheatC: 0,
      omegaParam: 0.72,
      inletNps: '6"',
      inletSch: 'Sch 40',
      inletLengthM: 1.9,
      inletElevM: 0.2,
      inletFittingsK: 1.45,
      outletNps: '8"',
      outletSch: 'Sch 40',
      outletLengthM: 15.0,
      outletFittingsK: 1.80,
      scenarios: {
        fireLiquid: { orientation: 'horizontal', headType: 'ellipsoidal', diameterM: 1.4, lengthM: 6.0, nllM: 1.1, elevAboveGradeM: 1.8, drainageAdequate: true, envFactorF: 0.5, latentHeatKjKg: 320 },
        fireGas: { exposedAreaM2: 26.0, normalGasTempC: 82.0, maxWallTempC: 593.0, envFactorF: 1.0 },
        blockedOutlet: { sourceType: 'pump_compressor', maxInflowKgHr: 22000, creditedOutflowKgHr: 0, safetyMarginFactor: 1.0 },
        cvFailure: { fluidPhase: 'liquid', ratedCv: 38.0, bypassCv: 0, upstreamPressBarg: 35.0, normalFlowCreditKgHr: 8000 },
        thermalExpansion: { heatInputKw: 520.0, alphaVPerC: 0.0015, cpLiqKjKgK: 2.40 },
        tubeRupture: { hpFluidPhase: 'liquid', tubeIdMm: 12.6, hpPressureBarg: 48.0 },
        abnormalHeat: { heatSourceType: 'reboiler_steam', heaterTag: 'E-5012 Stabilizer Reboiler', heatingMediumBarg: 28.0, normalDutyKw: 1100.0, abnormalSurgeFactor: 1.55, creditedCondenserDutyKw: 0, latentHeatKjKg: 320 }
      }
    }
  ];

  // =========================================================================
  // 7. PUMP & PROCESS LINE HYDRAULIC CALCULATIONS (API 610 / API 14E / IEC 60534)
  // =========================================================================

  /**
   * End-to-End Centrifugal Pump & Process Line Hydraulics Calculator ("HYTOS" Equivalent)
   * Standards Implemented:
   *   - API 610 (12th Ed.): Centrifugal Pumps for Petroleum, Petrochemical and Natural Gas Industries
   *     (NPSHa vs NPSHr cavitation margin, Rated/Normal/Min flow envelope, Shutoff / Max Discharge Pressure)
   *   - API RP 14E: Recommended Practice for Design and Installation of Offshore Production Platform Piping Systems
   *     (Erosional velocity limit v_e = C / sqrt(rho_mix), line sizing velocity & dP/100m criteria)
   *   - IEC 60534-2-1 / ISA-75.01: Control Valve Sizing (Allocated dP_CV, Required Cv at Min/Normal/Rated flow)
   */
  function calcPumpLoopHydraulics(params) {
    const {
      rhoKgM3 = 1035.0,           // Liquid density at pumping temperature (kg/m³)
      viscCp = 2.85,              // Dynamic viscosity (cP)
      vaporPressBara = 0.28,      // Fluid vapor pressure at pumping temp P_v (bara)
      atmPressureBara = 1.01325,  // Atmospheric pressure (bara)
      tempC = 52.0,               // Pumping temperature (°C)

      normalFlowM3Hr = 125.0,     // Normal operating volumetric flow (m³/h)
      ratedMarginPct = 10.0,      // Design / Rated flow margin over normal (%)
      minFlowPct = 30.0,          // Minimum continuous stable flow (% of rated)

      suctionVesselBarg = 1.20,   // Suction vessel operating gas blanket pressure (barg)
      suctionStaticHeadM = 4.20,  // Static liquid level above pump centerline Z_s (m, negative for suction lift)
      suctionNps = '6"',          // Suction line NPS
      suctionSch = 'Sch 40',// Suction line schedule
      suctionLengthM = 14.0,      // Suction pipe length (m)
      suctionFittingsK = 2.40,    // Suction fittings + strainer + isolation valve ΣK
      suctionStrainerDpBar = 0.05,// Clean/dirty suction strainer / filter ΔP (bar)

      destVesselBarg = 18.50,     // Destination vessel / header operating pressure (barg)
      dischargeStaticHeadM = 24.0,// Discharge static elevation above pump centerline Z_d (m)
      dischargeNps = '4"',        // Discharge line NPS
      dischargeSch = 'Sch 40',    // Discharge line schedule
      dischargeLengthM = 85.0,    // Discharge pipe length (m)
      dischargeFittingsK = 6.50,  // Discharge fittings (check valve, block valves, elbows) ΣK
      equipmentDpBar = 0.70,      // Heat exchanger / orifice / filter ΔP at rated flow (bar)

      cvMinDpBar = 0.70,          // Minimum control valve ΔP at rated flow (bar)
      cvDynamicPct = 30.0,        // Minimum control valve % of total dynamic friction drop (%)
      cvRatedMaxCv = 140.0,       // Selected control valve 100% open rated Cv (for % travel check)

      npshrM = 3.20,              // Vendor / API 610 Required NPSHr at rated flow (m)
      npshMarginReqM = 1.00,      // Company / API 610 minimum required NPSH margin (NPSHa - NPSHr, m)
      pumpEfficiencyPct = 74.0,   // Pump efficiency at rated point (%)
      motorEfficiencyPct = 94.0,  // Electric motor efficiency (%)
      shutoffRisePct = 20.0,      // Head rise from rated point to shutoff (%) — typical API 610 15-25%
      erosionalConstantC = 100.0, // API 14E erosional velocity constant C (USC: 100 continuous, 125 intermittent)
      roughnessMm = 0.0457        // Commercial carbon steel roughness (mm)
    } = params;

    const G_STD = 9.80665;
    const rho = Math.max(100.0, Number(rhoKgM3));
    const SG = rho / 999.0;
    const muCp = Math.max(0.05, Number(viscCp));
    const P_atm = Math.max(0.5, Number(atmPressureBara));
    const P_vapBara = Math.max(0.0, Number(vaporPressBara));

    const Q_normM3Hr = Math.max(0.1, Number(normalFlowM3Hr));
    const marginFrac = Math.max(0.0, Number(ratedMarginPct)) / 100.0;
    const Q_ratedM3Hr = Q_normM3Hr * (1.0 + marginFrac);
    const Q_minM3Hr = Q_ratedM3Hr * (Math.max(5.0, Number(minFlowPct)) / 100.0);

    const W_normKgHr = Q_normM3Hr * rho;
    const W_ratedKgHr = Q_ratedM3Hr * rho;

    // Helper conversions between pressure (bar) and liquid head (m of fluid)
    const barToHeadM = (bar) => (Number(bar) * 1e5) / (rho * G_STD);
    const headMToBar = (m) => (Number(m) * rho * G_STD) / 1e5;

    // 1. SUCTION LINE HYDRAULICS & NPSHa (evaluated at Rated Flow)
    const sucPipeObj = PIPE_SCHEDULES.find(p => p.nps === suctionNps) || PIPE_SCHEDULES[5];
    const sucIdMm = getPipeIdMm(sucPipeObj, suctionSch);

    const sucHydRated = computeSinglePipeHydraulics({
      flowKgHr: W_ratedKgHr,
      idMm: sucIdMm,
      lengthM: suctionLengthM,
      roughnessMm,
      sumK: suctionFittingsK,
      elevChangeM: 0,
      rhoKgM3: rho,
      viscCp: muCp,
      isGas: false
    });

    const sucFrictionBar = sucHydRated.dP_fricBar + Math.max(0, Number(suctionStrainerDpBar));
    const sucFrictionHeadM = barToHeadM(sucFrictionBar);
    const sucLineDpPer100mBar = (Number(suctionLengthM) > 0)
      ? ((sucHydRated.fDarcy * (100.0 / (sucIdMm / 1000.0)) * 0.5 * rho * sucHydRated.velocityMS * sucHydRated.velocityMS) / 1e5)
      : 0;

    const P_sucVesselBarg = Number(suctionVesselBarg);
    const P_sucVesselBara = P_sucVesselBarg + P_atm;
    const Z_s = Number(suctionStaticHeadM);
    const staticSuctionBar = headMToBar(Z_s);

    // Suction nozzle pressure at pump centerline
    const P_suctionNozzleBara = P_sucVesselBara + staticSuctionBar - sucFrictionBar;
    const P_suctionNozzleBarg = P_suctionNozzleBara - P_atm;

    // NPSHa (m) = (P_suc_vessel_bara - P_vap_bara)*10^5/(rho*g) + Z_s - h_f_suction
    const npshaM = barToHeadM(P_sucVesselBara - P_vapBara) + Z_s - sucFrictionHeadM;
    const npshrValM = Math.max(0.1, Number(npshrM));
    const npshMarginM = npshaM - npshrValM;
    const npshRatio = npshaM / npshrValM;
    const npshCompliant = (npshMarginM >= Number(npshMarginReqM)) && (npshRatio >= 1.10);

    // Suction velocity check (typical EPC pump suction criteria: v <= 1.5 m/s and dP/100m <= 0.25 bar/100m)
    const sucVelLimitMS = 1.50;
    const sucVelocityCompliant = sucHydRated.velocityMS <= sucVelLimitMS;

    // 2. DISCHARGE LINE HYDRAULICS (evaluated at Rated Flow)
    const disPipeObj = PIPE_SCHEDULES.find(p => p.nps === dischargeNps) || PIPE_SCHEDULES[4];
    const disIdMm = getPipeIdMm(disPipeObj, dischargeSch);

    const disHydRated = computeSinglePipeHydraulics({
      flowKgHr: W_ratedKgHr,
      idMm: disIdMm,
      lengthM: dischargeLengthM,
      roughnessMm,
      sumK: dischargeFittingsK,
      elevChangeM: 0,
      rhoKgM3: rho,
      viscCp: muCp,
      isGas: false
    });

    const disPipeFricBar = disHydRated.dP_fricBar;
    const equipDpRatedBar = Math.max(0, Number(equipmentDpBar));
    const disLineDpPer100mBar = (Number(dischargeLengthM) > 0)
      ? ((disHydRated.fDarcy * (100.0 / (disIdMm / 1000.0)) * 0.5 * rho * disHydRated.velocityMS * disHydRated.velocityMS) / 1e5)
      : 0;

    // API RP 14E Erosional Velocity: v_e (ft/s) = C / sqrt(rho_lb_ft3)
    const rhoLbFt3 = Units.kgm3ToLbft3(rho);
    const vErosionalFtS = Math.max(40, Number(erosionalConstantC)) / Math.sqrt(Math.max(0.1, rhoLbFt3));
    const vErosionalMS = Units.ftToM(vErosionalFtS);
    const disVelLimitMS = Math.min(3.50, 0.80 * vErosionalMS);
    const disVelocityCompliant = disHydRated.velocityMS <= disVelLimitMS;

    // 3. CONTROL VALVE PRESSURE DROP ALLOCATION & IEC 60534 Cv SIZING
    // System dynamic friction drop excluding CV at rated flow:
    const dynamicFrictionExCvBar = sucFrictionBar + disPipeFricBar + equipDpRatedBar;
    const cvFrac = Math.max(0.05, Math.min(0.80, Number(cvDynamicPct) / 100.0));
    // If CV takes cvFrac of total dynamic loss (dP_dyn_total = dP_ex_cv + dP_cv), then dP_cv = [cvFrac / (1 - cvFrac)] * dP_ex_cv
    const cvDpFromPctBar = (cvFrac / (1.0 - cvFrac)) * dynamicFrictionExCvBar;
    const cvAllocatedDpRatedBar = Math.max(Number(cvMinDpBar), cvDpFromPctBar);

    const totalDynamicRatedBar = dynamicFrictionExCvBar + cvAllocatedDpRatedBar;
    const cvActualPctOfDynamic = totalDynamicRatedBar > 0 ? (cvAllocatedDpRatedBar / totalDynamicRatedBar) * 100.0 : 0;

    // Destination pressure & static elevation head
    const P_destBarg = Number(destVesselBarg);
    const P_destBara = P_destBarg + P_atm;
    const Z_d = Number(dischargeStaticHeadM);
    const staticDischargeBar = headMToBar(Z_d);

    // Total Differential Pressure & Differential Head (TDH) at Rated Point
    const P_dischargeNozzleBara = P_destBara + staticDischargeBar + disPipeFricBar + equipDpRatedBar + cvAllocatedDpRatedBar;
    const P_dischargeNozzleBarg = P_dischargeNozzleBara - P_atm;

    const diffPressureRatedBar = Math.max(0.05, P_dischargeNozzleBara - P_suctionNozzleBara);
    const tdhRatedM = barToHeadM(diffPressureRatedBar);
    const tdhRatedFt = Units.mToFt(tdhRatedM);

    // Static head component of TDH (independent of flow Q)
    const staticDiffBar = (P_destBara - P_sucVesselBara) + headMToBar(Z_d - Z_s);
    const staticHeadM = barToHeadM(staticDiffBar);

    // Pump Curve H(Q) = H_shutoff - K_pump * (Q / Q_rated)^2
    const riseFrac = Math.max(0.05, Number(shutoffRisePct) / 100.0);
    const shutoffHeadM = tdhRatedM * (1.0 + riseFrac);
    const shutoffDiffBar = headMToBar(shutoffHeadM);

    // At shutoff (Q = 0), suction line friction is zero, so suction nozzle pressure equals P_suc_vessel + staticSuctionBar
    const P_suctionShutoffBarg = P_sucVesselBarg + staticSuctionBar;
    const maxDischargeBarg = P_suctionShutoffBarg + shutoffDiffBar;

    // IEC 60534-2-1 Liquid Critical Pressure Ratio factor F_F and Pressure Recovery Factor F_L (typical globe valve F_L = 0.90)
    const FL_GLOBE = 0.90;
    const P_critWaterBara = 220.64; // thermodynamic critical pressure reference
    const FF = 0.96 - 0.28 * Math.sqrt(Math.min(0.99, P_vapBara / P_critWaterBara));

    // Evaluate Control Valve ΔP and Required Cv across Min / Normal / Rated operating points
    // Along pump curve: H_pump(Q) = H_shutoff - (H_shutoff - H_rated)*(Q/Q_rated)^2
    // Friction in pipes + equipment scales as (Q/Q_rated)^2
    const evalCvPoint = (Q_m3Hr) => {
      const qRatio = Q_m3Hr / Q_ratedM3Hr;
      const pumpHeadM = shutoffHeadM - (shutoffHeadM - tdhRatedM) * qRatio * qRatio;
      const pumpDiffBar = headMToBar(pumpHeadM);
      const lineAndEquipLossBar = dynamicFrictionExCvBar * qRatio * qRatio;
      const availableCvDpBar = Math.max(0.05, pumpDiffBar - staticDiffBar - lineAndEquipLossBar);

      // Upstream pressure just before CV (approximated as pump discharge nozzle minus equipment + half discharge pipe loss)
      const sucLossAtQ = sucFrictionBar * qRatio * qRatio;
      const P_disAtQBara = (P_sucVesselBara + staticSuctionBar - sucLossAtQ) + pumpDiffBar;
      const P1_cvBara = Math.max(P_atm, P_disAtQBara - equipDpRatedBar * qRatio * qRatio - 0.5 * disPipeFricBar * qRatio * qRatio);
      const dP_chokedMaxBar = Math.max(0.05, FL_GLOBE * FL_GLOBE * (P1_cvBara - FF * P_vapBara));
      const isChoked = availableCvDpBar >= dP_chokedMaxBar;
      const dP_sizingBar = Math.min(availableCvDpBar, dP_chokedMaxBar);

      const Q_gpm = Units.m3HrToGpm(Q_m3Hr);
      const dP_psi = Units.barToPsi(dP_sizingBar);
      // IEC 60534 / ISA-75.01 liquid Cv: Cv = Q_gpm * sqrt(SG / dP_sizing_psi)
      const reqCv = Q_gpm * Math.sqrt(SG / Math.max(0.01, dP_psi));
      const pctOfSelectedCv = Number(cvRatedMaxCv) > 0 ? (reqCv / Number(cvRatedMaxCv)) * 100.0 : 0;
      return {
        flowM3Hr: Q_m3Hr,
        flowGpm: Q_gpm,
        pumpHeadM,
        availableCvDpBar,
        availableCvDpPsi: Units.barToPsi(availableCvDpBar),
        dP_sizingBar,
        dP_sizingPsi: dP_psi,
        isChoked,
        reqCv,
        pctOfSelectedCv
      };
    };

    const cvMin = evalCvPoint(Q_minM3Hr);
    const cvNormal = evalCvPoint(Q_normM3Hr);
    const cvRated = evalCvPoint(Q_ratedM3Hr);
    const cvControllabilityPass = cvNormal.pctOfSelectedCv >= 20.0 && cvRated.pctOfSelectedCv <= 90.0;

    // 4. HYDRAULIC, BRAKE (SHAFT), AND API 610 MOTOR NAMEPLATE POWER
    // P_hyd (kW) = Q (m³/h) * dP (bar) / 36.0
    const hydraulicPowerKw = (Q_ratedM3Hr * diffPressureRatedBar) / 36.0;
    const effPump = Math.max(0.15, Math.min(0.95, Number(pumpEfficiencyPct) / 100.0));
    const effMotor = Math.max(0.50, Math.min(0.99, Number(motorEfficiencyPct) / 100.0));
    const brakePowerKw = hydraulicPowerKw / effPump;
    const brakePowerHp = brakePowerKw * 1.341022;

    // API 610 Table 12 Motor Sizing Margin over Rated Brake Power:
    // < 22 kW (30 hp): 125% | 22–55 kW (30–75 hp): 115% | > 55 kW (75 hp): 110%
    const api610MarginFactor = brakePowerKw < 22.0 ? 1.25 : (brakePowerKw <= 55.0 ? 1.15 : 1.10);
    const minMotorRatingKw = brakePowerKw * api610MarginFactor;
    const standardIecMotorsKw = [1.5, 2.2, 3.0, 4.0, 5.5, 7.5, 11, 15, 18.5, 22, 30, 37, 45, 55, 75, 90, 110, 132, 160, 200, 250, 315, 355, 400, 500, 630, 800, 1000];
    const selectedMotorKw = standardIecMotorsKw.find(m => m >= minMotorRatingKw) || Math.ceil(minMotorRatingKw / 50) * 50;
    const electricalLoadKw = brakePowerKw / effMotor;

    // 5. SUCTION & DISCHARGE MULTI-NPS LINE SIZING TABLE (for quick pipe optimization)
    const pipeSizingComparison = PIPE_SCHEDULES.slice(0, 10).map(pipe => {
      const idS = getPipeIdMm(pipe, suctionSch);
      const idD = getPipeIdMm(pipe, dischargeSch);
      const hS = computeSinglePipeHydraulics({
        flowKgHr: W_ratedKgHr, idMm: idS, lengthM: 100.0, roughnessMm, sumK: 0, rhoKgM3: rho, viscCp: muCp, isGas: false
      });
      const hD = computeSinglePipeHydraulics({
        flowKgHr: W_ratedKgHr, idMm: idD, lengthM: 100.0, roughnessMm, sumK: 0, rhoKgM3: rho, viscCp: muCp, isGas: false
      });
      return {
        nps: pipe.nps,
        sucIdMm: idS,
        sucVelMS: hS.velocityMS,
        sucDp100mBar: hS.dP_fricBar,
        sucOk: hS.velocityMS <= sucVelLimitMS && hS.dP_fricBar <= 0.25,
        disIdMm: idD,
        disVelMS: hD.velocityMS,
        disDp100mBar: hD.dP_fricBar,
        disOk: hD.velocityMS <= disVelLimitMS && hD.dP_fricBar <= 0.80
      };
    });

    // 6. GENERATE PUMP HEAD vs SYSTEM RESISTANCE CURVE POINTS (0% to 125% of Rated Flow)
    const curvePoints = [];
    for (let pct = 0; pct <= 125; pct += 12.5) {
      const qM3Hr = Q_ratedM3Hr * (pct / 100.0);
      const qRatio = pct / 100.0;
      const pumpHead = Math.max(0, shutoffHeadM - (shutoffHeadM - tdhRatedM) * qRatio * qRatio);
      const sysHeadExCv = staticHeadM + barToHeadM(dynamicFrictionExCvBar) * qRatio * qRatio;
      const sysHeadWithRatedCv = staticHeadM + barToHeadM(totalDynamicRatedBar) * qRatio * qRatio;
      curvePoints.push({
        pctRated: pct,
        flowM3Hr: qM3Hr,
        flowGpm: Units.m3HrToGpm(qM3Hr),
        pumpHeadM: pumpHead,
        sysHeadExCvM: sysHeadExCv,
        sysHeadWithRatedCvM: sysHeadWithRatedCv
      });
    }

    // 7. STEP-BY-STEP WHITEBOX EQUATIONS
    const steps = [
      {
        title: '1. Suction Hydraulics & Available NPSH (NPSHa — API 610)',
        formula: 'NPSHa = [ (P_vessel,abs − P_vap) × 10⁵ / (ρ·g) ] + Z_s − h_f,suction',
        substitution: `P_s,abs = ${P_sucVesselBara.toFixed(3)} bara, P_v = ${P_vapBara.toFixed(3)} bara, Z_s = ${Z_s.toFixed(2)} m, ΔP_f,suc = ${sucFrictionBar.toFixed(3)} bar (${sucFrictionHeadM.toFixed(2)} m)`,
        result: `NPSHa = ${npshaM.toFixed(2)} m vs NPSHr = ${npshrValM.toFixed(2)} m (Margin = ${npshMarginM.toFixed(2)} m, Ratio = ${npshRatio.toFixed(2)} — ${npshCompliant ? 'PASS' : 'CAVITATION RISK'})`
      },
      {
        title: '2. Discharge Line Loss & API RP 14E Erosional Velocity Check',
        formula: 'ΔP_dis = [ f·(L_d/D_d) + ΣK_d ]·(ρ·v_d²/2) + ΔP_equip   |   v_e (ft/s) = C / √ρ(lb/ft³)',
        substitution: `NPS ${dischargeNps} (ID=${disIdMm.toFixed(1)} mm): v_d = ${disHydRated.velocityMS.toFixed(2)} m/s, ΔP_pipe = ${disPipeFricBar.toFixed(3)} bar, ΔP_equip = ${equipDpRatedBar.toFixed(2)} bar, v_e = ${vErosionalMS.toFixed(2)} m/s`,
        result: `P_dis,nozzle = ${P_dischargeNozzleBarg.toFixed(2)} barg (${P_dischargeNozzleBara.toFixed(2)} bara) | Velocity ${disVelocityCompliant ? 'PASS' : 'HIGH'}`
      },
      {
        title: '3. Control Valve Pressure Drop & IEC 60534-2-1 Sizing (Cv)',
        formula: 'ΔP_CV,rated = max(ΔP_CV,min, [ %Dyn / (1 − %Dyn) ] × ΔP_dyn,ex-CV)   |   Cv = Q(gpm) × √(SG / ΔP_psi)',
        substitution: `ΔP_CV,rated = ${cvAllocatedDpRatedBar.toFixed(2)} bar (${cvActualPctOfDynamic.toFixed(1)}% of dynamic drop) | SG = ${SG.toFixed(3)}`,
        result: `Cv_min = ${cvMin.reqCv.toFixed(1)} | Cv_norm = ${cvNormal.reqCv.toFixed(1)} (${cvNormal.pctOfSelectedCv.toFixed(0)}%) | Cv_rated = ${cvRated.reqCv.toFixed(1)} (${cvRated.pctOfSelectedCv.toFixed(0)}%)`
      },
      {
        title: '4. Total Differential Head (TDH), Shutoff Pressure & API 610 Power',
        formula: 'TDH = (P_dis − P_suc)×10⁵/(ρ·g)   |   P_hyd = Q·ΔP/36   |   P_brake = P_hyd / η_pump   |   P_shutoff = P_suc + (1 + Rise%)·ΔP_rated',
        substitution: `ΔP_rated = ${diffPressureRatedBar.toFixed(2)} bar, Q_rated = ${Q_ratedM3Hr.toFixed(1)} m³/h, η_p = ${pumpEfficiencyPct}%, Shutoff Rise = ${shutoffRisePct}%`,
        result: `TDH = ${tdhRatedM.toFixed(1)} m (${tdhRatedFt.toFixed(1)} ft) | P_hyd = ${hydraulicPowerKw.toFixed(1)} kW | P_shaft = ${brakePowerKw.toFixed(1)} kW (${brakePowerHp.toFixed(1)} hp) | Motor = ${selectedMotorKw} kW | P_shutoff = ${maxDischargeBarg.toFixed(2)} barg`
      }
    ];

    return {
      rhoKgM3: rho,
      SG,
      viscCp: muCp,
      vaporPressBara: P_vapBara,
      tempC: Number(tempC),
      Q_normM3Hr,
      Q_normGpm: Units.m3HrToGpm(Q_normM3Hr),
      Q_ratedM3Hr,
      Q_ratedGpm: Units.m3HrToGpm(Q_ratedM3Hr),
      Q_minM3Hr,
      Q_minGpm: Units.m3HrToGpm(Q_minM3Hr),
      W_normKgHr,
      W_ratedKgHr,
      W_ratedLbHr: Units.kgHrToLbHr(W_ratedKgHr),

      suction: {
        nps: suctionNps,
        schedule: suctionSch,
        idMm: sucIdMm,
        lengthM: Number(suctionLengthM),
        velocityMS: sucHydRated.velocityMS,
        velocityFtS: sucHydRated.velocityFtS,
        Re: sucHydRated.Re,
        fDarcy: sucHydRated.fDarcy,
        dP_pipeBar: sucHydRated.dP_fricBar,
        dP_strainerBar: Number(suctionStrainerDpBar),
        dP_totalBar: sucFrictionBar,
        dpPer100mBar: sucLineDpPer100mBar,
        nozzleBarg: P_suctionNozzleBarg,
        nozzleBara: P_suctionNozzleBara,
        velCompliant: sucVelocityCompliant,
        velLimitMS: sucVelLimitMS
      },

      discharge: {
        nps: dischargeNps,
        schedule: dischargeSch,
        idMm: disIdMm,
        lengthM: Number(dischargeLengthM),
        velocityMS: disHydRated.velocityMS,
        velocityFtS: disHydRated.velocityFtS,
        vErosionalMS,
        vErosionalFtS,
        Re: disHydRated.Re,
        fDarcy: disHydRated.fDarcy,
        dP_pipeBar: disPipeFricBar,
        dP_equipBar: equipDpRatedBar,
        dpPer100mBar: disLineDpPer100mBar,
        nozzleBarg: P_dischargeNozzleBarg,
        nozzleBara: P_dischargeNozzleBara,
        velCompliant: disVelocityCompliant,
        velLimitMS: disVelLimitMS
      },

      npsh: {
        npshaM,
        npshaFt: Units.mToFt(npshaM),
        npshrM: npshrValM,
        npshrFt: Units.mToFt(npshrValM),
        marginM: npshMarginM,
        marginReqM: Number(npshMarginReqM),
        ratio: npshRatio,
        compliant: npshCompliant
      },

      controlValve: {
        allocatedDpRatedBar: cvAllocatedDpRatedBar,
        pctOfDynamic: cvActualPctOfDynamic,
        selectedMaxCv: Number(cvRatedMaxCv),
        min: cvMin,
        normal: cvNormal,
        rated: cvRated,
        controllabilityPass: cvControllabilityPass
      },

      pump: {
        diffPressureRatedBar,
        diffPressureRatedPsi: Units.barToPsi(diffPressureRatedBar),
        tdhRatedM,
        tdhRatedFt,
        staticHeadM,
        shutoffHeadM,
        shutoffDiffBar,
        maxDischargeBarg,
        hydraulicPowerKw,
        brakePowerKw,
        brakePowerHp,
        api610MarginFactor,
        minMotorRatingKw,
        selectedMotorKw,
        electricalLoadKw,
        pumpEfficiencyPct: Number(pumpEfficiencyPct),
        motorEfficiencyPct: Number(motorEfficiencyPct)
      },

      pipeSizingComparison,
      curvePoints,
      steps
    };
  }

  // Reference EPC Pump Hydraulic Loops (inspired by Samsung E&A / Aramco / Chevron Phillips projects)
  const PUMP_LOOP_PRESETS = [
    {
      id: 'P-3102A/B',
      pumpTag: 'P-3102A/B',
      service: 'Lean MDEA Amine Booster Pump to Absorber C-1001',
      project: 'Fadhili Gas Plant — Acid Gas Removal Unit (AGRU)',
      FluidName: 'Lean MDEA Amine (50 wt%)',
      rhoKgM3: 1035.0,
      viscCp: 2.85,
      vaporPressBara: 0.28,
      tempC: 55.0,
      normalFlowM3Hr: 118.0,
      ratedMarginPct: 10.0,
      minFlowPct: 30.0,
      suctionVesselBarg: 1.15,
      suctionStaticHeadM: 4.50,
      suctionNps: '6"',
      suctionSch: 'Sch 40',
      suctionLengthM: 12.5,
      suctionFittingsK: 2.20,
      suctionStrainerDpBar: 0.05,
      destVesselBarg: 11.20,
      dischargeStaticHeadM: 21.0,
      dischargeNps: '4"',
      dischargeSch: 'Sch 40',
      dischargeLengthM: 78.0,
      dischargeFittingsK: 5.80,
      equipmentDpBar: 0.65,
      cvMinDpBar: 0.70,
      cvDynamicPct: 30.0,
      cvRatedMaxCv: 145.0,
      npshrM: 3.10,
      npshMarginReqM: 1.00,
      pumpEfficiencyPct: 75.0,
      motorEfficiencyPct: 94.0,
      shutoffRisePct: 20.0,
      erosionalConstantC: 100.0
    },
    {
      id: 'P-2004A/B',
      pumpTag: 'P-2004A/B',
      service: 'PP Splitter Reflux & Product Pump (Propylene)',
      project: 'Alujain PP Feed / Ras Laffan Petrochemical',
      FluidName: 'Liquid Propylene (C3= at Bubble Point)',
      rhoKgM3: 514.0,
      viscCp: 0.14,
      vaporPressBara: 16.61,
      tempC: 40.0,
      normalFlowM3Hr: 165.0,
      ratedMarginPct: 10.0,
      minFlowPct: 35.0,
      suctionVesselBarg: 15.60,
      suctionStaticHeadM: 6.80,
      suctionNps: '8"',
      suctionSch: 'Sch 40',
      suctionLengthM: 16.0,
      suctionFittingsK: 2.10,
      suctionStrainerDpBar: 0.04,
      destVesselBarg: 19.80,
      dischargeStaticHeadM: 38.0,
      dischargeNps: '6"',
      dischargeSch: 'Sch 40',
      dischargeLengthM: 95.0,
      dischargeFittingsK: 6.40,
      equipmentDpBar: 0.45,
      cvMinDpBar: 0.65,
      cvDynamicPct: 30.0,
      cvRatedMaxCv: 190.0,
      npshrM: 3.60,
      npshMarginReqM: 1.00,
      pumpEfficiencyPct: 76.0,
      motorEfficiencyPct: 94.5,
      shutoffRisePct: 18.0,
      erosionalConstantC: 100.0
    },
    {
      id: 'P-4101A/B',
      pumpTag: 'P-4101A/B',
      service: 'Caustic Wash Circulation Pump (RLPP Utilities)',
      project: 'Ras Laffan Petrochemical Project (RLPP)',
      FluidName: '10 wt% NaOH Caustic Solution',
      rhoKgM3: 1108.0,
      viscCp: 1.85,
      vaporPressBara: 0.09,
      tempC: 45.0,
      normalFlowM3Hr: 82.0,
      ratedMarginPct: 10.0,
      minFlowPct: 30.0,
      suctionVesselBarg: 0.35,
      suctionStaticHeadM: 3.40,
      suctionNps: '6"',
      suctionSch: 'Sch 40',
      suctionLengthM: 10.0,
      suctionFittingsK: 2.00,
      suctionStrainerDpBar: 0.05,
      destVesselBarg: 4.80,
      dischargeStaticHeadM: 16.5,
      dischargeNps: '4"',
      dischargeSch: 'Sch 40',
      dischargeLengthM: 64.0,
      dischargeFittingsK: 5.20,
      equipmentDpBar: 0.85,
      cvMinDpBar: 0.70,
      cvDynamicPct: 30.0,
      cvRatedMaxCv: 150.0,
      npshrM: 2.80,
      npshMarginReqM: 1.00,
      pumpEfficiencyPct: 72.0,
      motorEfficiencyPct: 93.0,
      shutoffRisePct: 20.0,
      erosionalConstantC: 100.0
    }
  ];

  // =========================================================================
  // 8. PROCESS & MECHANICAL VESSEL SIZING FROM SCRATCH
  //    (GPSA Ch. 7 · API 12J · API 521 §5.7.2 · ASME Sec. VIII Div. 1)
  // =========================================================================

  const ASME_VESSEL_MATERIALS = {
    'SA-516-70': {
      code: 'SA-516-70',
      name: 'SA-516 Gr 70 (Carbon Steel)',
      allowableStressMpa: 137.9, // 20,000 psi
      allowableStressPsi: 20000,
      densityKgM3: 7850
    },
    'SA-516-60': {
      code: 'SA-516-60',
      name: 'SA-516 Gr 60 (Carbon Steel — Sour Service)',
      allowableStressMpa: 117.9, // 17,100 psi
      allowableStressPsi: 17100,
      densityKgM3: 7850
    },
    'SA-240-316L': {
      code: 'SA-240-316L',
      name: 'SA-240 Type 316L (Stainless Steel)',
      allowableStressMpa: 115.1, // 16,700 psi
      allowableStressPsi: 16700,
      densityKgM3: 8000
    },
    'SA-240-304L': {
      code: 'SA-240-304L',
      name: 'SA-240 Type 304L (Stainless Steel)',
      allowableStressMpa: 115.1, // 16,700 psi
      allowableStressPsi: 16700,
      densityKgM3: 8000
    },
    'SA-387-11': {
      code: 'SA-387-11',
      name: 'SA-387 Gr 11 Cl 2 (1.25Cr-0.5Mo Alloy)',
      allowableStressMpa: 147.5, // 21,400 psi
      allowableStressPsi: 21400,
      densityKgM3: 7850
    },
    'SA-240-2205': {
      code: 'SA-240-2205',
      name: 'SA-240 UNS S32205 (Duplex Stainless)',
      allowableStressMpa: 177.2, // 25,700 psi
      allowableStressPsi: 25700,
      densityKgM3: 7805
    }
  };

  const COMMERCIAL_PLATES_MM = [
    6, 8, 10, 12, 14, 16, 18, 20, 22, 25, 28, 30, 32, 36, 40, 45, 50, 55, 60, 65, 70, 75, 80, 90, 100, 110, 120
  ];

  // Partial horizontal cylinder area fraction f_A(h/D) = (theta - sin(theta)) / (2*pi)
  function horizontalCylAreaFraction(hOverD) {
    const xi = Math.max(0, Math.min(1, Number(hOverD) || 0));
    if (xi <= 0) return 0;
    if (xi >= 1) return 1;
    const cosHalf = Math.max(-1, Math.min(1, 1 - 2 * xi));
    const theta = 2 * Math.acos(cosHalf);
    return (theta - Math.sin(theta)) / (2 * Math.PI);
  }

  // Inverse lookup: find h/D for a given cross-sectional area fraction f_A in [0, 1]
  function horizontalCylHeightFromFraction(targetFrac) {
    const f = Math.max(0, Math.min(1, Number(targetFrac) || 0));
    if (f <= 0) return 0;
    if (f >= 1) return 1;
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 32; i++) {
      const mid = 0.5 * (lo + hi);
      if (horizontalCylAreaFraction(mid) < f) lo = mid;
      else hi = mid;
    }
    return 0.5 * (lo + hi);
  }

  // Iterative droplet terminal settling velocity u_t (m/s) using Brown-Lawler / Schiller-Naumann drag C_D(Re_p)
  function calcDropletSettlingVelocity(dropletMicron, rhoGasKgM3, viscGasCp, rhoLiqKgM3) {
    const dpM = Math.max(10, Number(dropletMicron) || 400) * 1e-6;
    const rhoG = Math.max(0.05, Number(rhoGasKgM3) || 2.0);
    const rhoL = Math.max(rhoG + 10, Number(rhoLiqKgM3) || 700);
    const muG = Math.max(0.005, Number(viscGasCp) || 0.015) * 1e-3; // Pa.s
    const g = 9.80665;

    let ut = 0.25;
    let cd = 0.44;
    let rep = 100;
    for (let iter = 0; iter < 25; iter++) {
      rep = Math.max(0.01, (rhoG * ut * dpM) / muG);
      if (rep < 0.2) {
        cd = 24 / rep;
      } else if (rep < 1000) {
        cd = (24 / rep) * (1 + 0.15 * Math.pow(rep, 0.687));
      } else {
        cd = 0.44;
      }
      ut = Math.sqrt((4 * g * dpM * (rhoL - rhoG)) / (3 * cd * rhoG));
    }
    return { utMS: ut, cd, rep, dpM };
  }

  function selectNozzleByCriteria(flowM3S, rhoKgM3, maxVelocityMS, maxMomentumPa, scheduleName = 'Sch 40') {
    const q = Math.max(1e-5, Number(flowM3S) || 0);
    const rho = Math.max(0.1, Number(rhoKgM3) || 1.0);
    const vLim = Math.max(0.2, Number(maxVelocityMS) || 15.0);
    const jLim = Math.max(50, Number(maxMomentumPa) || 3750);

    let chosen = PIPE_SCHEDULES[PIPE_SCHEDULES.length - 1];
    for (const p of PIPE_SCHEDULES) {
      const idMm = getPipeIdMm(p, scheduleName);
      const areaM2 = Math.PI * Math.pow(idMm / 2000, 2);
      const v = q / areaM2;
      const j = rho * v * v;
      if (v <= vLim && j <= jLim) {
        chosen = p;
        break;
      }
    }
    const idMm = getPipeIdMm(chosen, scheduleName);
    const areaM2 = Math.PI * Math.pow(idMm / 2000, 2);
    const velocityMS = q / areaM2;
    const momentumPa = rho * velocityMS * velocityMS;

    return {
      nps: chosen.nps,
      dn: chosen.dn,
      idMm,
      velocityMS,
      velocityFtS: Units.mToFt(velocityMS),
      momentumPa,
      maxVelocityMS: vLim,
      maxMomentumPa: jLim,
      compliant: velocityMS <= vLim * 1.02 && momentumPa <= jLim * 1.02
    };
  }

  /**
   * Master Process & Mechanical Vessel Sizing Function
   * Supports:
   *  - 'vertical_ko': Vertical 2-Phase Knock-Out / Flash Drum (GPSA Ch. 7 / API 12J)
   *  - 'horizontal_surge': Horizontal 2-Phase Reflux / Surge Drum (GPSA Ch. 7)
   *  - 'flare_ko': Horizontal API 521 §5.7.2 Flare Knock-Out Drum (Droplet Settling)
   *  - 'three_phase': Horizontal 3-Phase Separator (Gas / Hydrocarbon / Free Water via Stokes' Law)
   */
  function calcVesselSizingFromScratch(params = {}) {
    const {
      vesselTag = 'V-1001',
      service = 'AGRU Rich Amine Flash & Knock-Out Drum',
      project = 'Fadhili Gas Plant — AGRU',
      vesselServiceType = 'vertical_ko', // 'vertical_ko', 'horizontal_surge', 'flare_ko', 'three_phase'
      orientation = vesselServiceType === 'vertical_ko' ? 'vertical' : 'horizontal',
      headType = 'ellipsoidal',          // 'ellipsoidal' (2:1), 'hemispherical', 'torispherical'
      internalsType = 'demister',        // 'demister', 'vane', 'gravity'
      inletDevice = 'half_pipe',         // 'none', 'half_pipe', 'schoepentoeter'

      // Operating & Fluid Properties
      operatingPressureBarg = 14.5,
      designPressureBarg = 18.0,         // If <= operatingPressureBarg, auto-calculated as max(1.1*P_op, P_op+1.72)
      operatingTempC = 55.0,
      designTempC = 85.0,
      vaporFlowKgHr = 28500.0,
      vaporDensityKgM3 = 16.4,
      vaporViscCp = 0.014,
      liquidFlowKgHr = 42000.0,
      liquidDensityKgM3 = 780.0,
      liquidViscCp = 0.65,
      latentHeatKjKg = 365.0,

      // 3-Phase Water Properties (used when vesselServiceType === 'three_phase')
      waterFlowKgHr = 8500.0,
      waterDensityKgM3 = 1015.0,
      waterViscCp = 0.80,
      waterRetentionMin = 10.0,

      // Separation & Holdup Criteria
      customKsbMS = 0,                   // 0 = auto GPSA K_SB with pressure derating
      vaporSafetyFactor = 0.85,          // Design at 85% of v_max
      holdupTimeMin = 5.0,               // LLL -> NLL minutes
      surgeTimeMin = 3.0,                // NLL -> HLL minutes
      flareDropletMicron = 400.0,        // API 521 Flare KO separable droplet size (300..600 um)
      targetLdRatio = orientation === 'vertical' ? 3.2 : 3.8,
      elevAboveGradeM = 2.0,             // Bottom of vessel above grade (m)

      // Manual Geometry Override (0 = Auto-Size from scratch)
      manualDiameterM = 0,
      manualLengthM = 0,

      // ASME Section VIII Div. 1 Mechanical Inputs
      materialCode = 'SA-516-70',
      jointEfficiencyE = 1.0,            // 1.0 (Full RT), 0.85 (Spot RT), 0.70 (No RT)
      corrosionAllowanceMm = 3.0
    } = params;

    const orient = orientation === 'vertical' ? 'vertical' : 'horizontal';
    const P_opBarg = Math.max(0, Number(operatingPressureBarg) || 0);
    const P_desBarg = Number(designPressureBarg) > P_opBarg
      ? Number(designPressureBarg)
      : Number(Math.max(P_opBarg * 1.10, P_opBarg + 1.72).toFixed(2));

    const W_vapKgHr = Math.max(1, Number(vaporFlowKgHr) || 1);
    const rhoV = Math.max(0.08, Number(vaporDensityKgM3) || 1.2);
    const Q_vapM3Hr = W_vapKgHr / rhoV;
    const q_vapM3S = Q_vapM3Hr / 3600.0;

    const W_liqKgHr = Math.max(1, Number(liquidFlowKgHr) || 1);
    const rhoL = Math.max(rhoV + 20, Number(liquidDensityKgM3) || 750.0);
    const Q_liqM3Hr = W_liqKgHr / rhoL;
    const q_liqM3S = Q_liqM3Hr / 3600.0;

    const isThreePhase = vesselServiceType === 'three_phase';
    const W_watKgHr = isThreePhase ? Math.max(0, Number(waterFlowKgHr) || 0) : 0;
    const rhoW = Math.max(rhoL + 30, Number(waterDensityKgM3) || 1000.0);
    const Q_watM3Hr = W_watKgHr / rhoW;
    const q_watM3S = Q_watM3Hr / 3600.0;

    // 1. Souders-Brown Factor K_SB & GPSA Fig. 7-9 Pressure Derating
    const baseKsbMap = {
      demister: 0.107, // 0.351 ft/s wire-mesh pad
      vane:     0.150, // 0.492 ft/s vane mist extractor
      gravity:  0.055  // 0.180 ft/s gravity settling without internals
    };
    const baseKsb = baseKsbMap[internalsType] || 0.107;
    const pressureDeratingFactor = P_opBarg <= 6.9
      ? 1.0
      : Math.max(0.65, 1.0 - 0.0045 * (P_opBarg - 6.9));
    const effectiveKsbMS = Number(customKsbMS) > 0
      ? Number(customKsbMS)
      : baseKsb * (orient === 'horizontal' ? 1.20 : 1.0) * pressureDeratingFactor;
    const effectiveKsbFtS = Units.mToFt(effectiveKsbMS);

    const vMaxSoudersBrownMS = effectiveKsbMS * Math.sqrt((rhoL - rhoV) / rhoV);
    const vAllowVaporMS = vMaxSoudersBrownMS * Math.max(0.4, Math.min(1.0, Number(vaporSafetyFactor) || 0.85));

    // API 521 §5.7.2 Droplet Settling (for Flare KO Drum & Horizontal Droplet Verification)
    const dropletSettling = calcDropletSettlingVelocity(flareDropletMicron, rhoV, vaporViscCp, rhoL);
    const governingSettlingVelMS = vesselServiceType === 'flare_ko'
      ? dropletSettling.utMS
      : vAllowVaporMS;

    // 2. Liquid Holdup, Surge & Water Retention Volumes (m³)
    const tauHoldMin = Math.max(0.5, Number(holdupTimeMin) || 5.0);
    const tauSurgeMin = Math.max(0.5, Number(surgeTimeMin) || 3.0);
    const V_holdupM3 = Q_liqM3Hr * (tauHoldMin / 60.0);
    const V_surgeM3 = Q_liqM3Hr * (tauSurgeMin / 60.0);
    const V_activeLiqM3 = V_holdupM3 + V_surgeM3;
    const tauWatMin = isThreePhase ? Math.max(2.0, Number(waterRetentionMin) || 10.0) : 0;
    const V_waterM3 = isThreePhase ? Q_watM3Hr * (tauWatMin / 60.0) : 0;

    // 3. Preliminary Feed Inlet Nozzle Diameter (needed for vertical disengagement zone)
    const totalFeedKgHr = W_vapKgHr + W_liqKgHr + W_watKgHr;
    const totalFeedM3S = q_vapM3S + q_liqM3S + q_watM3S;
    const rhoMixKgM3 = totalFeedM3S > 0 ? (totalFeedKgHr / 3600.0) / totalFeedM3S : rhoL;
    const maxInletJ = inletDevice === 'schoepentoeter' ? 4000 : (inletDevice === 'half_pipe' ? 1500 : 1000);
    const inletNozzle = selectNozzleByCriteria(totalFeedM3S, rhoMixKgM3, 25.0, maxInletJ);
    const vaporNozzle = selectNozzleByCriteria(q_vapM3S, rhoV, 22.0, 3750);
    const liquidNozzle = selectNozzleByCriteria(q_liqM3S + q_watM3S, rhoL, 1.1, 1500);

    // 4. Solve Vessel Diameter D_i (m) and Tangent-to-Tangent Length L_TT (m)
    const roundStepM = (val, step = 0.15, minVal = 0.60) => Math.max(minVal, Math.ceil((val - 1e-6) / step) * step);

    let D_m = 1.20;
    let L_m = 3.60;
    let lllM = 0.30;
    let nilM = 0; // 3-Phase Normal Interface Level (Water/Oil)
    let nllM = 1.00;
    let hllM = 1.45;
    let hhllM = 1.65;
    let inletCenterlineM = 2.15;
    let demisterBottomM = 2.90;
    let actualVaporVelMS = 0;
    let vaporVelUtilizationPct = 0;
    let stokesOilWaterInfo = null;
    let reentrainment = null;

    const minD_vapVerticalM = Math.sqrt((4 * q_vapM3S) / (Math.PI * Math.max(0.05, governingSettlingVelMS)));

    if (orient === 'vertical') {
      D_m = Number(manualDiameterM) > 0.3
        ? Number(manualDiameterM)
        : roundStepM(minD_vapVerticalM, 0.15, 0.60);

      for (let iter = 0; iter < 20; iter++) {
        const areaCrossM2 = (Math.PI * D_m * D_m) / 4.0;
        lllM = 0.30;
        const hHoldM = V_holdupM3 / areaCrossM2;
        const hSurgeM = V_surgeM3 / areaCrossM2;
        nllM = lllM + hHoldM;
        hllM = nllM + hSurgeM;
        hhllM = hllM + 0.20;
        const dInletM = inletNozzle.idMm / 1000.0;
        inletCenterlineM = hhllM + Math.max(0.30, 0.25 * D_m) + 0.5 * dInletM;
        const disengageHeightM = Math.max(0.60, 0.60 * D_m);
        demisterBottomM = inletCenterlineM + 0.5 * dInletM + disengageHeightM;
        const topZoneM = internalsType === 'gravity' ? 0.35 : (0.15 + Math.max(0.30, 0.15 * D_m));
        const calcL = roundStepM(demisterBottomM + topZoneM, 0.15, 1.50);

        if (Number(manualDiameterM) > 0.3 || (calcL / D_m) <= 5.0 || D_m >= 6.0) {
          L_m = Number(manualLengthM) > 0.5 ? Number(manualLengthM) : calcL;
          break;
        }
        D_m = Number((D_m + 0.15).toFixed(2));
      }

      const areaCrossM2 = (Math.PI * D_m * D_m) / 4.0;
      actualVaporVelMS = q_vapM3S / areaCrossM2;
      vaporVelUtilizationPct = (actualVaporVelMS / Math.max(0.01, governingSettlingVelMS)) * 100.0;
    } else {
      // Horizontal Vessel (2-Phase Surge/Reflux, API 521 Flare KO, or 3-Phase Separator)
      const targetLD = Math.max(2.0, Math.min(7.0, Number(targetLdRatio) || 3.8));

      // Minimum vapor space height above HHLL is max(0.30 m, 0.20 * D) -> HHLL <= 0.80 * D
      const fracHHLL_max = 0.80;
      const fracHLL_target = 0.74;
      const fracLLL_base = isThreePhase ? 0.32 : 0.18;

      const areaFracHLL = horizontalCylAreaFraction(fracHLL_target);
      const areaFracLLL = horizontalCylAreaFraction(fracLLL_base);
      const activeAreaFrac = Math.max(0.15, areaFracHLL - areaFracLLL);

      // Required diameter from liquid holdup + surge volume at target L/D:
      // V_active = activeAreaFrac * (pi * D^2 / 4) * (targetLD * D)
      const D_fromLiqM = Math.pow((4 * (V_activeLiqM3 + V_waterM3)) / (Math.PI * activeAreaFrac * targetLD), 1 / 3);

      // Required diameter from horizontal vapor settling:
      // Vapor cross-section A_vap = (1 - f_A(HHLL)) * pi * D^2 / 4
      // Settling requirement: L / v_axial >= h_vap / u_settling  =>  A_vap >= q_vap * (h_vap / (u_settling * L))
      const vapAreaFrac = Math.max(0.12, 1.0 - horizontalCylAreaFraction(fracHHLL_max));
      const D_fromVapM = Math.sqrt((4 * q_vapM3S * 0.22) / (Math.PI * vapAreaFrac * Math.max(0.02, governingSettlingVelMS) * targetLD));

      D_m = Number(manualDiameterM) > 0.3
        ? Number(manualDiameterM)
        : roundStepM(Math.max(0.75, D_fromLiqM, D_fromVapM), 0.15, 0.75);

      for (let iter = 0; iter < 25; iter++) {
        const cylAreaM2 = (Math.PI * D_m * D_m) / 4.0;
        const hVapMinM = Math.max(0.30, 0.20 * D_m);
        hhllM = Math.max(0.45 * D_m, D_m - hVapMinM);
        hllM = Math.max(0.40 * D_m, hhllM - Math.max(0.10, 0.06 * D_m));

        const fHLL = horizontalCylAreaFraction(hllM / D_m);
        const fMinBottom = horizontalCylAreaFraction(Math.max(0.15, 0.14 * D_m) / D_m);
        const fAvailForLiq = Math.max(0.12, fHLL - fMinBottom);

        // Required length to hold V_activeLiqM3 + V_waterM3 inside fAvailForLiq
        const L_reqLiqM = (V_activeLiqM3 + V_waterM3) / (cylAreaM2 * fAvailForLiq);

        // Required length for vapor droplet settling across hVap = D_m - hhllM
        const fHHLL = horizontalCylAreaFraction(hhllM / D_m);
        const areaVapM2 = Math.max(0.05 * cylAreaM2, (1 - fHHLL) * cylAreaM2);
        const hVapM = D_m - hhllM;
        const L_reqVapM = (q_vapM3S / areaVapM2) * (hVapM / Math.max(0.02, governingSettlingVelMS));

        const calcL = roundStepM(Math.max(D_m * 2.2, L_reqLiqM, L_reqVapM), 0.15, 1.80);

        // GPSA Eq. 7-10 re-entrainment screen on the axial gas velocity for this trial D / L
        const vAxialTrialMS = q_vapM3S / areaVapM2;
        const kHTrialMS = effectiveKsbMS * Math.pow(Math.max(1, Units.mToFt(calcL)) / 10.0, 0.56);
        const vHMaxTrialMS = kHTrialMS * Math.sqrt(Math.max(0, rhoL - rhoV) / Math.max(1e-6, rhoV));
        const reentrainOk = vAxialTrialMS <= vHMaxTrialMS;

        if (Number(manualDiameterM) > 0.3 || ((calcL / D_m) <= 5.5 && reentrainOk) || D_m >= 6.0) {
          L_m = Number(manualLengthM) > 0.5 ? Number(manualLengthM) : calcL;
          break;
        }
        D_m = Number((D_m + 0.15).toFixed(2));
      }

      // Compute exact liquid levels (NIL, LLL, NLL, HLL, HHLL) for the selected D_m & L_m
      const cylVolTotalM3 = ((Math.PI * D_m * D_m) / 4.0) * L_m;
      const hMinClearM = Math.max(0.15, 0.14 * D_m);
      const fBottomClear = horizontalCylAreaFraction(hMinClearM / D_m);
      const fWater = V_waterM3 / Math.max(0.1, cylVolTotalM3);
      const fLLL = Math.min(0.45, fBottomClear + fWater);
      const fHold = V_holdupM3 / Math.max(0.1, cylVolTotalM3);
      const fSurge = V_surgeM3 / Math.max(0.1, cylVolTotalM3);
      const fNLL = Math.min(0.68, fLLL + fHold);
      const fHLL = Math.min(0.78, fNLL + fSurge);
      const fHHLL = Math.min(0.84, fHLL + 0.05);

      nilM = isThreePhase ? horizontalCylHeightFromFraction(fLLL) * D_m : 0;
      lllM = horizontalCylHeightFromFraction(fLLL) * D_m;
      nllM = horizontalCylHeightFromFraction(fNLL) * D_m;
      hllM = horizontalCylHeightFromFraction(fHLL) * D_m;
      hhllM = Math.min(D_m - Math.max(0.30, 0.18 * D_m), Math.max(hllM + 0.08, horizontalCylHeightFromFraction(fHHLL) * D_m));
      inletCenterlineM = D_m - 0.5 * (D_m - hhllM);
      demisterBottomM = hhllM + 0.4 * (D_m - hhllM);

      const areaVapFinalM2 = Math.max(0.02, (1 - horizontalCylAreaFraction(hhllM / D_m)) * ((Math.PI * D_m * D_m) / 4.0));
      actualVaporVelMS = q_vapM3S / areaVapFinalM2;
      const gasResidenceSec = L_m / Math.max(0.01, actualVaporVelMS);
      const dropletFallSec = (D_m - hhllM) / Math.max(0.01, governingSettlingVelMS);
      vaporVelUtilizationPct = (dropletFallSec / Math.max(0.1, gasResidenceSec)) * 100.0;

      // GPSA Eq. 7-10 horizontal re-entrainment screen: K_H = K_V · (L / 10 ft)^0.56, v_H,max = K_H · √((ρ_L − ρ_V)/ρ_V)
      const L_ft = Units.mToFt(L_m);
      const kHorizMS = effectiveKsbMS * Math.pow(Math.max(1, L_ft) / 10.0, 0.56);
      const vHorizMaxMS = kHorizMS * Math.sqrt(Math.max(0, rhoL - rhoV) / Math.max(1e-6, rhoV));
      reentrainment = {
        kHorizMS,
        vHorizMaxMS,
        gasResidenceSec,
        dropletFallSec,
        utilizationPct: (actualVaporVelMS / Math.max(0.01, vHorizMaxMS)) * 100.0,
        compliant: actualVaporVelMS <= vHorizMaxMS
      };

      if (isThreePhase) {
        // Stokes' Law settling velocity for 500 um water droplets in hydrocarbon phase
        const g = 9.80665;
        const dpWaterInOilM = 500e-6;
        const muOilPaS = Math.max(0.05, Number(liquidViscCp) || 0.65) * 1e-3;
        const vtWaterInOilMS = (g * dpWaterInOilM * dpWaterInOilM * Math.abs(rhoW - rhoL)) / (18 * muOilPaS);
        const oilLayerThicknessM = Math.max(0.08, nllM - nilM);
        const settlingTimeMin = (oilLayerThicknessM / Math.max(1e-5, vtWaterInOilMS)) / 60.0;
        stokesOilWaterInfo = {
          vtWaterInOilMmS: vtWaterInOilMS * 1000,
          oilLayerThicknessM,
          settlingTimeMin,
          availableResidenceMin: tauHoldMin,
          compliant: settlingTimeMin <= tauHoldMin
        };
      }
    }

    // 5. Vessel Total Volume, Liquid Holdup Volume & API 521 Fire Relief Preview
    const headVolFactor = headType === 'hemispherical'
      ? (Math.PI / 6.0)
      : (headType === 'torispherical' ? 0.0847 * 2 : (Math.PI / 12.0)); // 2 heads combined factor * D^3
    const totalVesselVolumeM3 = ((Math.PI * D_m * D_m) / 4.0) * L_m + headVolFactor * Math.pow(D_m, 3);
    const ldRatio = L_m / D_m;
    const ldCompliant = orient === 'vertical' ? (ldRatio >= 2.0 && ldRatio <= 5.5) : (ldRatio >= 2.2 && ldRatio <= 6.0);

    const firePreview = calcFireLiquidVessel({
      orientation: orient,
      headType: headType === 'torispherical' ? 'ellipsoidal' : headType,
      diameterM: D_m,
      lengthM: L_m,
      nllM,
      elevAboveGradeM,
      drainageAdequate: true,
      envFactorF: 1.0,
      latentHeatKjKg
    });

    // 6. ASME Section VIII Division 1 Mechanical Wall Thickness, MAWP & Weight
    const mat = ASME_VESSEL_MATERIALS[materialCode] || ASME_VESSEL_MATERIALS['SA-516-70'];
    const S_mpa = mat.allowableStressMpa;
    const E_joint = Math.max(0.6, Math.min(1.0, Number(jointEfficiencyE) || 1.0));
    const CA_mm = Math.max(0, Number(corrosionAllowanceMm) || 3.0);
    const P_desMpa = P_desBarg * 0.1; // 1 bar = 0.1 MPa
    const R_corrodedMm = (D_m * 1000.0) / 2.0 + CA_mm;
    const D_corrodedMm = D_m * 1000.0 + 2.0 * CA_mm;

    // UG-27 Cylindrical Shell (Circumferential Stress)
    const tShellCorrodedMm = (P_desMpa * R_corrodedMm) / Math.max(10, S_mpa * E_joint - 0.6 * P_desMpa);
    const tShellReqMm = tShellCorrodedMm + CA_mm;

    // UG-32 Formed Head
    let tHeadCorrodedMm = 0;
    if (headType === 'hemispherical') {
      tHeadCorrodedMm = (P_desMpa * R_corrodedMm) / Math.max(10, 2 * S_mpa * E_joint - 0.2 * P_desMpa);
    } else if (headType === 'torispherical') {
      tHeadCorrodedMm = (0.885 * P_desMpa * D_corrodedMm) / Math.max(10, S_mpa * E_joint - 0.1 * P_desMpa);
    } else {
      // 2:1 Ellipsoidal Head
      tHeadCorrodedMm = (P_desMpa * D_corrodedMm) / Math.max(10, 2 * S_mpa * E_joint - 0.2 * P_desMpa);
    }
    const tHeadReqMm = tHeadCorrodedMm + CA_mm;

    // Minimum practical fabrication plate thickness by diameter (ASME UG-16 + shop handling stiffness)
    const minFabThicknessMm = D_m <= 1.0 ? 6 : (D_m <= 2.0 ? 8 : (D_m <= 3.0 ? 10 : 12));
    const pickCommercialPlate = (tReq) => {
      const target = Math.max(minFabThicknessMm, tReq);
      return COMMERCIAL_PLATES_MM.find(p => p >= target) || Math.ceil(target);
    };

    const tShellSelectedMm = pickCommercialPlate(tShellReqMm);
    const tHeadSelectedMm = pickCommercialPlate(tHeadReqMm);

    // Corroded MAWP (barg) from selected commercial shell plate
    const tNetShellMm = Math.max(1.5, tShellSelectedMm - CA_mm);
    const mawpCorrodedMpa = (S_mpa * E_joint * tNetShellMm) / (R_corrodedMm + 0.6 * tNetShellMm);
    const mawpCorrodedBarg = mawpCorrodedMpa * 10.0;

    // Fabricated Steel Weight (Shell + 2 Heads + 15% Nozzles/Skirt/Saddles allowance)
    const shellSurfaceM2 = Math.PI * (D_m + tShellSelectedMm / 1000.0) * L_m;
    const twoHeadsSurfaceM2 = (headType === 'hemispherical' ? Math.PI : 2 * 1.084) * Math.pow(D_m + tHeadSelectedMm / 1000.0, 2);
    const steelVolumeM3 = shellSurfaceM2 * (tShellSelectedMm / 1000.0) + twoHeadsSurfaceM2 * (tHeadSelectedMm / 1000.0);
    const emptyWeightKg = steelVolumeM3 * mat.densityKgM3 * 1.15;
    const normalLiquidVolM3 = orient === 'vertical'
      ? ((Math.PI * D_m * D_m) / 4.0) * nllM
      : totalVesselVolumeM3 * horizontalCylAreaFraction(nllM / D_m);
    const operatingWeightKg = emptyWeightKg + normalLiquidVolM3 * rhoL;
    const hydrotestWeightKg = emptyWeightKg + totalVesselVolumeM3 * 1000.0;

    // 7. Partial Fill Curve Points (for Horizontal Fill / Level Chart) & L/D Weight Curve
    const fillCurvePoints = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1.0].map(xi => {
      const volPct = orient === 'vertical' ? xi * 100 : horizontalCylAreaFraction(xi) * 100;
      const wetPct = orient === 'vertical' ? xi * 100 : (Math.acos(Math.max(-1, Math.min(1, 1 - 2 * xi))) / Math.PI) * 100;
      return { hOverD: xi, volPct, wetPct };
    });

    const ldCurvePoints = [2.0, 2.5, 3.0, 3.5, 4.0, 4.5, 5.0, 5.5].map(ld => {
      const eqD = Math.pow((4 * totalVesselVolumeM3) / (Math.PI * ld), 1 / 3);
      const eqL = ld * eqD;
      const eqR = (eqD * 1000) / 2 + CA_mm;
      const eqTshell = Math.max(minFabThicknessMm, (P_desMpa * eqR) / Math.max(10, S_mpa * E_joint - 0.6 * P_desMpa) + CA_mm);
      const eqSurf = Math.PI * eqD * eqL + 2.168 * eqD * eqD;
      const eqWtTonnes = (eqSurf * (eqTshell / 1000) * mat.densityKgM3 * 1.15) / 1000.0;
      return { ld, eqD, eqL, eqWtTonnes };
    });

    // 8. Whitebox Calculation Steps
    const steps = [
      {
        title: 'Step 1 — Souders-Brown & Droplet Settling Velocity (GPSA Ch. 7 / API 521)',
        symbolic: 'v_max = K_SB · √((ρ_L − ρ_V) / ρ_V)   |   Q_V = W_V / ρ_V',
        substitution: `K_SB = ${effectiveKsbMS.toFixed(4)} m/s (${effectiveKsbFtS.toFixed(3)} ft/s, f_P = ${pressureDeratingFactor.toFixed(3)}), ρ_L = ${rhoL.toFixed(1)} kg/m³, ρ_V = ${rhoV.toFixed(2)} kg/m³`,
        result: `v_max = ${vMaxSoudersBrownMS.toFixed(2)} m/s (Design v_allow = ${governingSettlingVelMS.toFixed(2)} m/s, Actual v_V = ${actualVaporVelMS.toFixed(2)} m/s)`
      },
      {
        title: 'Step 2 — Liquid Holdup, Surge Volume & Level Table (API 12J / GPSA)',
        symbolic: 'V_hold = Q_L · (τ_hold / 60)   |   V_surge = Q_L · (τ_surge / 60)',
        substitution: `Q_L = ${Q_liqM3Hr.toFixed(1)} m³/h (${Units.m3HrToGpm(Q_liqM3Hr).toFixed(1)} gpm), τ_hold = ${tauHoldMin} min, τ_surge = ${tauSurgeMin} min`,
        result: `V_hold = ${V_holdupM3.toFixed(2)} m³, V_surge = ${V_surgeM3.toFixed(2)} m³ | LLL=${lllM.toFixed(2)}m, NLL=${nllM.toFixed(2)}m, HLL=${hllM.toFixed(2)}m, HHLL=${hhllM.toFixed(2)}m`
      },
      {
        title: 'Step 3 — Selected Vessel Geometry & API 521 Pool Fire Wetted Area',
        symbolic: 'D_i × L_TT (T/T)   |   A_ws (≤ 7.62 m above grade)   |   Q_fire = C · F · A_ws^0.82',
        substitution: `ID = ${D_m.toFixed(2)} m (${(D_m * 1000).toFixed(0)} mm), L_TT = ${L_m.toFixed(2)} m, L/D = ${ldRatio.toFixed(2)}, Total Vol = ${totalVesselVolumeM3.toFixed(1)} m³`,
        result: `A_tot = ${firePreview.totalAreaM2.toFixed(1)} m², Wetted A_ws = ${firePreview.wettedAreaM2.toFixed(1)} m² → Fire Relief W_fire = ${firePreview.reliefRateKgHr.toFixed(0)} kg/h`
      },
      {
        title: 'Step 4 — ASME Section VIII Div. 1 Wall Thickness & Corroded MAWP (UG-27 / UG-32)',
        symbolic: 't_shell = (P_d · R_i) / (S · E − 0.6 · P_d) + CA   |   t_head (2:1 Ellip) = (P_d · D_i) / (2·S·E − 0.2·P_d) + CA',
        substitution: `Material = ${mat.name} (S = ${S_mpa} MPa), E = ${E_joint}, P_d = ${P_desBarg.toFixed(2)} barg (${P_desMpa.toFixed(3)} MPa), CA = ${CA_mm} mm`,
        result: `t_shell = ${tShellReqMm.toFixed(2)} mm → Nominal ${tShellSelectedMm} mm | t_head = ${tHeadReqMm.toFixed(2)} mm → Nominal ${tHeadSelectedMm} mm | Corroded MAWP = ${mawpCorrodedBarg.toFixed(2)} barg`
      },
      {
        title: 'Step 5 — Nozzle Sizing & Inlet Momentum Criteria (GPSA Ch. 7 / API 14E)',
        symbolic: 'J_in = ρ_mix · v_in²   |   v_nozzle = Q / A_pipe',
        substitution: `Inlet (${inletDevice}): ρ_mix = ${rhoMixKgM3.toFixed(1)} kg/m³, Limit J_max = ${inletNozzle.maxMomentumPa} Pa | Vap Limit = ${vaporNozzle.maxVelocityMS} m/s | Liq Limit = ${liquidNozzle.maxVelocityMS} m/s`,
        result: `N1 Inlet: ${inletNozzle.nps} (v=${inletNozzle.velocityMS.toFixed(1)} m/s, ρv²=${inletNozzle.momentumPa.toFixed(0)} Pa) | N2 Vap: ${vaporNozzle.nps} (v=${vaporNozzle.velocityMS.toFixed(1)} m/s) | N3 Liq: ${liquidNozzle.nps} (v=${liquidNozzle.velocityMS.toFixed(2)} m/s)`
      }
    ];

    return {
      vesselTag,
      service,
      project,
      vesselServiceType,
      orientation: orient,
      headType,
      internalsType,
      inletDevice,
      operatingPressureBarg: P_opBarg,
      designPressureBarg: P_desBarg,
      operatingTempC: Number(operatingTempC),
      designTempC: Number(designTempC),
      flows: {
        W_vapKgHr,
        Q_vapM3Hr,
        rhoV,
        W_liqKgHr,
        Q_liqM3Hr,
        rhoL,
        W_watKgHr,
        Q_watM3Hr,
        rhoW,
        rhoMixKgM3,
        latentHeatKjKg: Number(latentHeatKjKg)
      },
      separation: {
        effectiveKsbMS,
        effectiveKsbFtS,
        pressureDeratingFactor,
        vMaxSoudersBrownMS,
        governingSettlingVelMS,
        actualVaporVelMS,
        vaporVelUtilizationPct,
        vaporCompliant: vaporVelUtilizationPct <= 100.5,
        dropletSettling,
        stokesOilWaterInfo,
        reentrainment
      },
      holdup: {
        tauHoldMin,
        tauSurgeMin,
        tauWatMin,
        V_holdupM3,
        V_surgeM3,
        V_activeLiqM3,
        V_waterM3,
        normalLiquidVolM3
      },
      geometry: {
        diameterM: D_m,
        diameterMm: D_m * 1000,
        diameterFt: Units.mToFt(D_m),
        lengthM: L_m,
        lengthMm: L_m * 1000,
        lengthFt: Units.mToFt(L_m),
        ldRatio,
        ldCompliant,
        totalVolumeM3: totalVesselVolumeM3,
        elevAboveGradeM: Number(elevAboveGradeM),
        levels: {
          nilM,
          lllM,
          nllM,
          hllM,
          hhllM,
          inletCenterlineM,
          demisterBottomM
        }
      },
      nozzles: {
        inlet: inletNozzle,
        vaporOutlet: vaporNozzle,
        liquidOutlet: liquidNozzle
      },
      mechanical: {
        materialCode: mat.code,
        materialName: mat.name,
        allowableStressMpa: S_mpa,
        allowableStressPsi: mat.allowableStressPsi,
        jointEfficiencyE: E_joint,
        corrosionAllowanceMm: CA_mm,
        tShellReqMm,
        tShellReqIn: tShellReqMm / 25.4,
        tShellSelectedMm,
        tHeadReqMm,
        tHeadReqIn: tHeadReqMm / 25.4,
        tHeadSelectedMm,
        mawpCorrodedBarg,
        mawpCorrodedPsig: Units.barToPsi(mawpCorrodedBarg),
        emptyWeightKg,
        operatingWeightKg,
        hydrotestWeightKg
      },
      firePreview,
      fillCurvePoints,
      ldCurvePoints,
      steps
    };
  }

  // Reference EPC Process Vessel Presets (Coupled to PSV-1001A, PSV-2004, PSV-5010, and Pump P-3102A/B)
  const VESSEL_SIZING_PRESETS = [
    {
      id: 'V-1001',
      vesselTag: 'V-1001',
      service: 'AGRU Rich Amine Flash & Knock-Out Drum',
      project: 'Fadhili Gas Plant — Acid Gas Removal Unit (AGRU)',
      vesselServiceType: 'vertical_ko',
      orientation: 'vertical',
      headType: 'ellipsoidal',
      internalsType: 'demister',
      inletDevice: 'half_pipe',
      operatingPressureBarg: 14.5,
      designPressureBarg: 18.0,
      operatingTempC: 55.0,
      designTempC: 90.0,
      vaporFlowKgHr: 28500.0,
      vaporDensityKgM3: 16.4,
      vaporViscCp: 0.014,
      liquidFlowKgHr: 42000.0,
      liquidDensityKgM3: 1020.0,
      liquidViscCp: 1.85,
      latentHeatKjKg: 420.0,
      waterFlowKgHr: 0,
      waterDensityKgM3: 1015.0,
      waterViscCp: 0.80,
      waterRetentionMin: 10.0,
      customKsbMS: 0,
      vaporSafetyFactor: 0.85,
      holdupTimeMin: 5.0,
      surgeTimeMin: 3.0,
      flareDropletMicron: 400.0,
      targetLdRatio: 3.2,
      elevAboveGradeM: 2.5,
      manualDiameterM: 0,
      manualLengthM: 0,
      materialCode: 'SA-516-70',
      jointEfficiencyE: 1.0,
      corrosionAllowanceMm: 3.0
    },
    {
      id: 'V-2004',
      vesselTag: 'V-2004',
      service: 'PP Splitter Overhead Reflux & Product Accumulator Drum',
      project: 'Alujain PP Feed / Ras Laffan Petrochemical',
      vesselServiceType: 'horizontal_surge',
      orientation: 'horizontal',
      headType: 'ellipsoidal',
      internalsType: 'demister',
      inletDevice: 'schoepentoeter',
      operatingPressureBarg: 15.6,
      designPressureBarg: 18.5,
      operatingTempC: 40.0,
      designTempC: 75.0,
      vaporFlowKgHr: 19500.0,
      vaporDensityKgM3: 34.2,
      vaporViscCp: 0.011,
      liquidFlowKgHr: 84800.0,
      liquidDensityKgM3: 514.0,
      liquidViscCp: 0.14,
      latentHeatKjKg: 338.0,
      waterFlowKgHr: 0,
      waterDensityKgM3: 1000.0,
      waterViscCp: 0.80,
      waterRetentionMin: 10.0,
      customKsbMS: 0,
      vaporSafetyFactor: 0.85,
      holdupTimeMin: 5.0,
      surgeTimeMin: 2.5,
      flareDropletMicron: 400.0,
      targetLdRatio: 3.6,
      elevAboveGradeM: 4.2,
      manualDiameterM: 0,
      manualLengthM: 0,
      materialCode: 'SA-516-70',
      jointEfficiencyE: 1.0,
      corrosionAllowanceMm: 3.0
    },
    {
      id: 'V-5001',
      vesselTag: 'V-5001',
      service: 'HP Main Flare Header Knock-Out Drum (API 521 §5.7.2)',
      project: 'Fadhili Gas Plant — Flare & Relief System',
      vesselServiceType: 'flare_ko',
      orientation: 'horizontal',
      headType: 'ellipsoidal',
      internalsType: 'gravity',
      inletDevice: 'half_pipe',
      operatingPressureBarg: 0.75,
      designPressureBarg: 3.50,
      operatingTempC: 65.0,
      designTempC: 150.0,
      vaporFlowKgHr: 68000.0,
      vaporDensityKgM3: 2.45,
      vaporViscCp: 0.013,
      liquidFlowKgHr: 32000.0,
      liquidDensityKgM3: 685.0,
      liquidViscCp: 0.55,
      latentHeatKjKg: 350.0,
      waterFlowKgHr: 0,
      waterDensityKgM3: 1000.0,
      waterViscCp: 0.80,
      waterRetentionMin: 10.0,
      customKsbMS: 0,
      vaporSafetyFactor: 0.90,
      holdupTimeMin: 15.0,
      surgeTimeMin: 5.0,
      flareDropletMicron: 400.0,
      targetLdRatio: 3.5,
      elevAboveGradeM: 1.8,
      manualDiameterM: 0,
      manualLengthM: 0,
      materialCode: 'SA-516-60',
      jointEfficiencyE: 0.85,
      corrosionAllowanceMm: 3.0
    },
    {
      id: 'V-3002',
      vesselTag: 'V-3002',
      service: 'HP Production 3-Phase Gas / Condensate / Sour Water Separator',
      project: 'Central Processing Facility — Inlet Separation',
      vesselServiceType: 'three_phase',
      orientation: 'horizontal',
      headType: 'ellipsoidal',
      internalsType: 'vane',
      inletDevice: 'schoepentoeter',
      operatingPressureBarg: 28.0,
      designPressureBarg: 32.0,
      operatingTempC: 50.0,
      designTempC: 95.0,
      vaporFlowKgHr: 45000.0,
      vaporDensityKgM3: 26.8,
      vaporViscCp: 0.015,
      liquidFlowKgHr: 54000.0,
      liquidDensityKgM3: 740.0,
      liquidViscCp: 0.85,
      latentHeatKjKg: 330.0,
      waterFlowKgHr: 18500.0,
      waterDensityKgM3: 1020.0,
      waterViscCp: 0.72,
      waterRetentionMin: 10.0,
      customKsbMS: 0,
      vaporSafetyFactor: 0.85,
      holdupTimeMin: 6.0,
      surgeTimeMin: 3.0,
      flareDropletMicron: 400.0,
      targetLdRatio: 4.0,
      elevAboveGradeM: 2.2,
      manualDiameterM: 0,
      manualLengthM: 0,
      materialCode: 'SA-516-60',
      jointEfficiencyE: 1.0,
      corrosionAllowanceMm: 4.5
    }
  ];

  // =========================================================================
  // 9. P&ID SYSTEM TOPOLOGY & API 521 TABLE 1 SCENARIO IDENTIFICATION ENGINE
  // =========================================================================

  const PID_SYSTEM_PRESETS = [
    {
      id: 'PID-1014',
      pidNumber: 'FGP-AGRU-PID-1014 Rev.2',
      systemTitle: 'AGRU Amine Contactor Overhead & Letdown System',
      linkedPsvTag: 'PSV-1001A',
      protectedTag: 'C-1001',
      protectedService: 'Amine Contactor Column (Acid Gas Removal)',
      equipmentType: 'fractionator_column',
      operatingPressureBarg: 19.8,
      mawpBarg: 22.5,
      fluidPhase: 'gas',
      relievingTempC: 68.0,
      mw: 38.5,
      k: 1.29,
      z: 0.88,
      rhoLiqKgM3: 780.0,
      latentHeatKjKg: 390.0,
      upstreamSource: {
        sourceTag: 'HP Raw Gas Header / K-1001',
        sourceType: 'upstream_header',
        maxSourcePressureBarg: 62.0,
        maxInflowKgHr: 28450,
        outletBlockValvePresent: true,
        outletValveTag: 'XV-1014 (Overhead ESD Block Valve)'
      },
      controlValve: {
        present: true,
        cvTag: 'FCV-1014 (Rich Amine / Feed Letdown CV)',
        fluidPhase: 'gas',
        upstreamPressureBarg: 48.0,
        ratedCv: 42.0,
        bypassCv: 0.0,
        normalOutflowCreditKgHr: 8000
      },
      abnormalHeat: {
        present: true,
        heaterTag: 'E-1002 Regenerator Steam Reboiler (TV-1002)',
        heatSourceType: 'reboiler_steam',
        heatingMediumBarg: 16.0,
        normalDutyKw: 950.0,
        abnormalSurgeFactor: 1.50,
        creditedCondenserDutyKw: 0.0
      },
      fireZone: {
        inFireZone: true,
        liquidInventoryPresent: true,
        orientation: 'vertical',
        headType: 'ellipsoidal',
        diameterM: 2.8,
        lengthM: 14.0,
        nllM: 3.5,
        elevAboveGradeM: 3.2,
        drainageAdequate: true,
        envFactorF: 0.30,
        unwettedExposedAreaM2: 68.0
      },
      exchanger: {
        present: false,
        exchangerTag: 'E-1001 Lean/Rich Exchanger',
        hpSidePressureBarg: 21.0,
        tubeIdMm: 15.7,
        hpFluidPhase: 'liquid',
        coldSideBlockInPossible: true,
        thermalHeatDutyKw: 180.0
      }
    },
    {
      id: 'PID-2042',
      pidNumber: 'ALJ-PP-PID-2042 Rev.4',
      systemTitle: 'Propylene Splitter Overhead & Steam Reboiler Loop',
      linkedPsvTag: 'PSV-2004',
      protectedTag: 'V-2004 / C-2004',
      protectedService: 'PP Splitter Overhead Reflux Drum & Reboiler System',
      equipmentType: 'separator_drum',
      operatingPressureBarg: 16.2,
      mawpBarg: 18.5,
      fluidPhase: 'gas',
      relievingTempC: 52.0,
      mw: 42.08,
      k: 1.15,
      z: 0.82,
      rhoLiqKgM3: 514.0,
      latentHeatKjKg: 338.0,
      upstreamSource: {
        sourceTag: 'C-2004 Overhead Vapor Line',
        sourceType: 'pump_compressor',
        maxSourcePressureBarg: 24.0,
        maxInflowKgHr: 14200,
        outletBlockValvePresent: true,
        outletValveTag: 'PV-2004B (Overhead Product Block)'
      },
      controlValve: {
        present: true,
        cvTag: 'FCV-2042 (Depropanizer Feed Letdown CV)',
        fluidPhase: 'gas',
        upstreamPressureBarg: 28.0,
        ratedCv: 30.0,
        bypassCv: 0.0,
        normalOutflowCreditKgHr: 5200
      },
      abnormalHeat: {
        present: true,
        heaterTag: 'E-2004 LP Steam Reboiler (TV-2042 Fail-Open)',
        heatSourceType: 'reboiler_steam',
        heatingMediumBarg: 24.0,
        normalDutyKw: 920.0,
        abnormalSurgeFactor: 1.65,
        creditedCondenserDutyKw: 0.0
      },
      fireZone: {
        inFireZone: true,
        liquidInventoryPresent: true,
        orientation: 'horizontal',
        headType: 'ellipsoidal',
        diameterM: 3.2,
        lengthM: 12.5,
        nllM: 2.3,
        elevAboveGradeM: 2.0,
        drainageAdequate: true,
        envFactorF: 1.0,
        unwettedExposedAreaM2: 42.0
      },
      exchanger: {
        present: false,
        exchangerTag: 'E-2005 Overhead Condenser',
        hpSidePressureBarg: 16.5,
        tubeIdMm: 12.5,
        hpFluidPhase: 'liquid',
        coldSideBlockInPossible: true,
        thermalHeatDutyKw: 220.0
      }
    },
    {
      id: 'PID-3108',
      pidNumber: 'RLP2-UTL-PID-3108 Rev.1',
      systemTitle: 'Lean Amine Booster Pump & Cooler Discharge Loop',
      linkedPsvTag: 'PSV-3102',
      protectedTag: 'P-3102A/B Discharge',
      protectedService: 'Lean Amine Booster Pump Discharge Header',
      equipmentType: 'pump_discharge_header',
      operatingPressureBarg: 11.2,
      mawpBarg: 14.0,
      fluidPhase: 'liquid',
      relievingTempC: 55.0,
      mw: 32.0,
      k: 1.32,
      z: 0.95,
      rhoLiqKgM3: 1035.0,
      latentHeatKjKg: 2150.0,
      upstreamSource: {
        sourceTag: 'P-3102A/B Booster Pump (Shutoff Head)',
        sourceType: 'pump_compressor',
        maxSourcePressureBarg: 16.8,
        maxInflowKgHr: 42500,
        outletBlockValvePresent: true,
        outletValveTag: 'FCV-3102 (Downstream Isolation / Fail-Closed)'
      },
      controlValve: {
        present: false,
        cvTag: 'None Upstream (Pump Suction from Atmospheric Tank)',
        fluidPhase: 'liquid',
        upstreamPressureBarg: 3.5,
        ratedCv: 35.0,
        bypassCv: 0.0,
        normalOutflowCreditKgHr: 12000
      },
      abnormalHeat: {
        present: false,
        heaterTag: 'No Reboiler / Fired Heater on Pump Discharge',
        heatSourceType: 'hot_oil_coil',
        heatingMediumBarg: 6.0,
        normalDutyKw: 0.0,
        abnormalSurgeFactor: 1.0,
        creditedCondenserDutyKw: 0.0
      },
      fireZone: {
        inFireZone: false,
        liquidInventoryPresent: true,
        orientation: 'horizontal',
        headType: 'ellipsoidal',
        diameterM: 1.8,
        lengthM: 5.0,
        nllM: 1.2,
        elevAboveGradeM: 1.5,
        drainageAdequate: true,
        envFactorF: 1.0,
        unwettedExposedAreaM2: 20.0
      },
      exchanger: {
        present: false,
        exchangerTag: 'E-3102 Lean Amine Air/Water Cooler',
        hpSidePressureBarg: 11.5,
        tubeIdMm: 12.5,
        hpFluidPhase: 'liquid',
        coldSideBlockInPossible: true,
        thermalHeatDutyKw: 410.0
      }
    },
    {
      id: 'PID-5010',
      pidNumber: 'FGP-CND-PID-5010 Rev.0',
      systemTitle: 'HP/LP Feed-Effluent Exchanger & Stabilizer Preheat System',
      linkedPsvTag: 'PSV-5010',
      protectedTag: 'E-5010 Shell (LP Side)',
      protectedService: 'Feed/Effluent Exchanger Cold Side Shell',
      equipmentType: 'heat_exchanger',
      operatingPressureBarg: 12.0,
      mawpBarg: 15.0,
      fluidPhase: 'twophase',
      relievingTempC: 82.0,
      mw: 58.12,
      k: 1.12,
      z: 0.84,
      rhoLiqKgM3: 580.0,
      latentHeatKjKg: 320.0,
      upstreamSource: {
        sourceTag: 'P-5001 Condensate Feed Pump',
        sourceType: 'pump_compressor',
        maxSourcePressureBarg: 18.2,
        maxInflowKgHr: 22000,
        outletBlockValvePresent: true,
        outletValveTag: 'HV-5010 (Exchanger Shell Outlet Block)'
      },
      controlValve: {
        present: true,
        cvTag: 'LCV-5010 (HP Separator Condensate Letdown CV)',
        fluidPhase: 'liquid',
        upstreamPressureBarg: 35.0,
        ratedCv: 38.0,
        bypassCv: 0.0,
        normalOutflowCreditKgHr: 8000
      },
      abnormalHeat: {
        present: true,
        heaterTag: 'E-5012 Stabilizer Steam Reboiler (TV-5012)',
        heatSourceType: 'reboiler_steam',
        heatingMediumBarg: 28.0,
        normalDutyKw: 1100.0,
        abnormalSurgeFactor: 1.55,
        creditedCondenserDutyKw: 0.0
      },
      fireZone: {
        inFireZone: true,
        liquidInventoryPresent: true,
        orientation: 'horizontal',
        headType: 'ellipsoidal',
        diameterM: 1.4,
        lengthM: 6.0,
        nllM: 1.1,
        elevAboveGradeM: 1.8,
        drainageAdequate: true,
        envFactorF: 0.50,
        unwettedExposedAreaM2: 26.0
      },
      exchanger: {
        present: true,
        exchangerTag: 'E-5010 HP Tube Bundle (48 barg → 15 barg Shell)',
        hpSidePressureBarg: 48.0,
        tubeIdMm: 12.6,
        hpFluidPhase: 'liquid',
        coldSideBlockInPossible: true,
        thermalHeatDutyKw: 520.0
      }
    }
  ];

  // Add flat convenience aliases on each PID_SYSTEM_PRESETS entry for UI & JSON interoperability
  PID_SYSTEM_PRESETS.forEach(pr => {
    pr.equipmentTag = pr.protectedTag;
    pr.equipmentService = pr.protectedService;
    pr.psvTag = pr.linkedPsvTag;
    pr.upstreamSourceDesc = pr.upstreamSource.sourceTag;
    pr.upstreamMaxSourceBarg = pr.upstreamSource.maxSourcePressureBarg;
    pr.maxSourceInflowKgHr = pr.upstreamSource.maxInflowKgHr;
    pr.hasOutletBlockValve = pr.upstreamSource.outletBlockValvePresent;
    pr.cvTag = pr.controlValve.cvTag;
    pr.cvUpstreamPressBarg = pr.controlValve.upstreamPressureBarg;
    pr.cvRatedMaxCv = pr.controlValve.present ? pr.controlValve.ratedCv : 0;
    pr.cvBypassCv = pr.controlValve.bypassCv || 0;
    pr.cvNormalFlowCreditKgHr = pr.controlValve.normalOutflowCreditKgHr || 0;
    pr.cvFluidPhase = pr.controlValve.fluidPhase;
    pr.hasUpstreamControlValve = pr.controlValve.present;
    pr.reboilerNormalDutyKw = pr.abnormalHeat.present ? pr.abnormalHeat.normalDutyKw : 0;
    pr.reboilerSurgeFactor = pr.abnormalHeat.abnormalSurgeFactor || 1.5;
    pr.hasReboilerOrHeater = pr.abnormalHeat.present;
    pr.exchangerHpBarg = pr.exchanger.present ? pr.exchanger.hpSidePressureBarg : 0;
    pr.exchangerTubeIdMm = pr.exchanger.tubeIdMm || 15.7;
    pr.exchangerHpPhase = pr.exchanger.hpFluidPhase || 'liquid';
    pr.hasHeatExchanger = pr.exchanger.present;
    pr.inFireZone = pr.fireZone.inFireZone;
    pr.fireDiameterM = pr.fireZone.diameterM;
    pr.fireLengthM = pr.fireZone.lengthM;
    pr.fireNllM = pr.fireZone.nllM;
    pr.pidSummaryNotes = `${pr.pidNumber} — ${pr.systemTitle}. Protected: ${pr.protectedTag} (${pr.protectedService}, MAWP = ${pr.mawpBarg} barg, P_op = ${pr.operatingPressureBarg} barg). Upstream source: ${pr.upstreamSource.sourceTag} (${pr.upstreamSource.maxSourcePressureBarg} barg, ${pr.upstreamSource.maxInflowKgHr} kg/h). CV: ${pr.controlValve.cvTag} (Cv=${pr.controlValve.ratedCv}, P_up=${pr.controlValve.upstreamPressureBarg} barg). Reboiler: ${pr.abnormalHeat.heaterTag} (${pr.abnormalHeat.normalDutyKw} kW × ${pr.abnormalHeat.abnormalSurgeFactor}). Exchanger HP: ${pr.exchanger.hpSidePressureBarg} barg.`;
  });

  /**
   * Evaluates a P&ID System Topology per API 521 §4 (Table 1) to determine which
   * overpressure scenarios are CREDIBLE vs. NOT CREDIBLE based on pressure sources,
   * valve failure modes, abnormal heat input, exchanger tube pressure ratios, and fire zone.
   */
  function evaluatePidScenarioIdentification(pidSpec = {}, tagOverride = null) {
    const base = PID_SYSTEM_PRESETS[0];
    const p = {
      ...base,
      ...pidSpec,
      upstreamSource: { ...base.upstreamSource, ...(pidSpec.upstreamSource || {}) },
      controlValve: { ...base.controlValve, ...(pidSpec.controlValve || {}) },
      abnormalHeat: { ...base.abnormalHeat, ...(pidSpec.abnormalHeat || {}) },
      fireZone: { ...base.fireZone, ...(pidSpec.fireZone || {}) },
      exchanger: { ...base.exchanger, ...(pidSpec.exchanger || {}) }
    };

    // Synchronize flat UI overrides into nested topology objects when provided
    if (pidSpec.upstreamMaxSourceBarg !== undefined) p.upstreamSource.maxSourcePressureBarg = Number(pidSpec.upstreamMaxSourceBarg);
    if (pidSpec.maxSourceInflowKgHr !== undefined) p.upstreamSource.maxInflowKgHr = Number(pidSpec.maxSourceInflowKgHr);
    if (pidSpec.hasOutletBlockValve !== undefined) p.upstreamSource.outletBlockValvePresent = Boolean(pidSpec.hasOutletBlockValve);
    if (pidSpec.upstreamSourceDesc !== undefined) p.upstreamSource.sourceTag = String(pidSpec.upstreamSourceDesc);

    if (pidSpec.cvUpstreamPressBarg !== undefined) p.controlValve.upstreamPressureBarg = Number(pidSpec.cvUpstreamPressBarg);
    if (pidSpec.cvRatedMaxCv !== undefined) {
      p.controlValve.ratedCv = Number(pidSpec.cvRatedMaxCv);
      p.controlValve.present = Number(pidSpec.cvRatedMaxCv) > 0 && Number(p.controlValve.upstreamPressureBarg) > 0;
    }
    if (pidSpec.hasUpstreamControlValve !== undefined) p.controlValve.present = Boolean(pidSpec.hasUpstreamControlValve);

    if (pidSpec.reboilerNormalDutyKw !== undefined) {
      p.abnormalHeat.normalDutyKw = Number(pidSpec.reboilerNormalDutyKw);
      p.abnormalHeat.present = Number(pidSpec.reboilerNormalDutyKw) > 0;
    }
    if (pidSpec.reboilerSurgeFactor !== undefined) p.abnormalHeat.abnormalSurgeFactor = Number(pidSpec.reboilerSurgeFactor);
    if (pidSpec.hasReboilerOrHeater !== undefined) p.abnormalHeat.present = Boolean(pidSpec.hasReboilerOrHeater);

    if (pidSpec.exchangerHpBarg !== undefined) {
      p.exchanger.hpSidePressureBarg = Number(pidSpec.exchangerHpBarg);
      p.exchanger.present = Number(pidSpec.exchangerHpBarg) > 0;
    }
    if (pidSpec.hasHeatExchanger !== undefined) p.exchanger.present = Boolean(pidSpec.hasHeatExchanger);
    if (pidSpec.inFireZone !== undefined) p.fireZone.inFireZone = Boolean(pidSpec.inFireZone);

    const mawp = Math.max(0.5, Number(p.mawpBarg) || 18.0);
    const opPress = Math.max(0.1, Number(p.operatingPressureBarg) || 14.0);
    const atmBara = (tagOverride && Number(tagOverride.atmPressureBara)) || 1.01325;
    const mw = Math.max(2.0, Number(p.mw) || 28.0);
    const k = Math.max(1.02, Number(p.k) || 1.25);
    const z = Math.max(0.2, Number(p.z) || 0.90);
    const rhoL = Math.max(100.0, Number(p.rhoLiqKgM3) || 750.0);
    const latent = Math.max(30.0, Number(p.latentHeatKjKg) || 338.0);
    const tempC = Number(p.relievingTempC) || 60.0;

    // Build the 7 scenario parameter objects from the P&ID system spec
    const scenarioPatch = {
      fireLiquid: {
        orientation: p.fireZone.orientation || 'horizontal',
        headType: p.fireZone.headType || 'ellipsoidal',
        diameterM: Number(p.fireZone.diameterM) || 2.4,
        lengthM: Number(p.fireZone.lengthM) || 8.0,
        nllM: Number(p.fireZone.nllM) || 1.5,
        elevAboveGradeM: Number(p.fireZone.elevAboveGradeM) ?? 1.8,
        drainageAdequate: p.fireZone.drainageAdequate !== false,
        envFactorF: Number(p.fireZone.envFactorF) || 1.0,
        latentHeatKjKg: latent
      },
      fireGas: {
        exposedAreaM2: Number(p.fireZone.unwettedExposedAreaM2) || 40.0,
        normalGasTempC: tempC,
        maxWallTempC: 593.0,
        envFactorF: 1.0
      },
      blockedOutlet: {
        sourceType: p.upstreamSource.sourceType === 'upstream_header' ? 'upstream_header' : 'pump_compressor',
        maxInflowKgHr: Number(p.upstreamSource.maxInflowKgHr) || 20000,
        creditedOutflowKgHr: 0,
        safetyMarginFactor: 1.0
      },
      cvFailure: {
        fluidPhase: p.controlValve.fluidPhase || 'gas',
        ratedCv: Number(p.controlValve.ratedCv) || 35.0,
        bypassCv: Number(p.controlValve.bypassCv) || 0.0,
        upstreamPressBarg: Number(p.controlValve.upstreamPressureBarg) || 35.0,
        normalFlowCreditKgHr: Number(p.controlValve.normalOutflowCreditKgHr) || 0
      },
      abnormalHeat: {
        heatSourceType: p.abnormalHeat.heatSourceType || 'reboiler_steam',
        heaterTag: p.abnormalHeat.heaterTag || 'Reboiler / Heater',
        heatingMediumBarg: Number(p.abnormalHeat.heatingMediumBarg) || 18.0,
        normalDutyKw: Number(p.abnormalHeat.normalDutyKw) || 950.0,
        abnormalSurgeFactor: Number(p.abnormalHeat.abnormalSurgeFactor) || 1.55,
        creditedCondenserDutyKw: Number(p.abnormalHeat.creditedCondenserDutyKw) || 0.0,
        latentHeatKjKg: latent
      },
      thermalExpansion: {
        heatInputKw: Number(p.exchanger.thermalHeatDutyKw) || 250.0,
        alphaVPerC: 0.0012,
        cpLiqKjKgK: 2.40
      },
      tubeRupture: {
        hpFluidPhase: p.exchanger.hpFluidPhase || 'liquid',
        tubeIdMm: Number(p.exchanger.tubeIdMm) || 15.7,
        hpPressureBarg: Number(p.exchanger.hpSidePressureBarg) || 45.0
      }
    };

    // Run all 7 calculations
    const resFireLiq = calcFireLiquidVessel(scenarioPatch.fireLiquid);
    const resFireGas = calcFireGasVessel({
      ...scenarioPatch.fireGas,
      setPressureBarg: mawp,
      operatingPressureBarg: opPress,
      atmPressureBara: atmBara,
      mw,
      k
    });
    const resBlocked = calcBlockedOutlet(scenarioPatch.blockedOutlet);
    const resCv = calcControlValveFailure({
      ...scenarioPatch.cvFailure,
      setPressureBarg: mawp,
      atmPressureBara: atmBara,
      tempC,
      mw,
      z,
      rhoLiqKgM3: rhoL
    });
    const resAbnHeat = calcAbnormalHeatInput(scenarioPatch.abnormalHeat);
    const resThermal = calcThermalExpansion({
      ...scenarioPatch.thermalExpansion,
      rhoLiqKgM3: rhoL
    });
    const resTube = calcTubeRupture({
      ...scenarioPatch.tubeRupture,
      lpSetPressureBarg: mawp,
      atmPressureBara: atmBara,
      rhoHpKgM3: rhoL,
      mwHp: mw,
      kHp: k,
      zHp: z,
      tempHpC: tempC
    });

    // API 521 §4 Credibility Rules
    const pUpSource = Number(p.upstreamSource.maxSourcePressureBarg) || 0;
    const blockedCredible = !!p.upstreamSource.outletBlockValvePresent && pUpSource > mawp;
    const blockedReason = !p.upstreamSource.outletBlockValvePresent
      ? 'No downstream block/isolation valve on outlet path (open path to downstream vessel).'
      : (pUpSource > mawp
          ? `${p.upstreamSource.sourceTag} max pressure (${pUpSource.toFixed(1)} barg) exceeds protected MAWP (${mawp.toFixed(1)} barg) when ${p.upstreamSource.outletValveTag || 'outlet valve'} closes.`
          : `Source max/shutoff pressure (${pUpSource.toFixed(1)} barg) ≤ Protected MAWP (${mawp.toFixed(1)} barg) — system settles out without overpressure.`);

    const pCvUp = Number(p.controlValve.upstreamPressureBarg) || 0;
    const cvCredible = !!p.controlValve.present && pCvUp > mawp && Number(p.controlValve.ratedCv) > 0;
    const cvReason = !p.controlValve.present
      ? 'No upstream pressure-letdown or feed control valve feeding this equipment.'
      : (pCvUp > mawp
          ? `${p.controlValve.cvTag} fails wide open (Cv = ${(Number(p.controlValve.ratedCv) + Number(p.controlValve.bypassCv || 0)).toFixed(1)}) from ${pCvUp.toFixed(1)} barg upstream (> ${mawp.toFixed(1)} barg MAWP).`
          : `Upstream pressure (${pCvUp.toFixed(1)} barg) ≤ Protected MAWP (${mawp.toFixed(1)} barg) — fail-open CV cannot exceed MAWP.`);

    const abnCredible = !!p.abnormalHeat.present && resAbnHeat.netHeatInputKw > 0;
    const abnReason = !p.abnormalHeat.present
      ? 'No reboiler, steam heating coil, or fired heater attached to this equipment.'
      : `${p.abnormalHeat.heaterTag} fail-open / surge (${resAbnHeat.normalDutyKw.toFixed(0)} kW × ${resAbnHeat.abnormalSurgeFactor.toFixed(2)} = ${resAbnHeat.maxAbnormalDutyKw.toFixed(0)} kW) generates boil-off vapor above MAWP.`;

    const fireLiqCredible = !!p.fireZone.inFireZone && !!p.fireZone.liquidInventoryPresent && Number(p.fireZone.elevAboveGradeM) < 7.62;
    const fireLiqReason = !p.fireZone.inFireZone
      ? 'Equipment is not located inside a flammable pool-fire zone.'
      : (!p.fireZone.liquidInventoryPresent
          ? 'No normal liquid inventory inside vessel (evaluate unwetted gas fire instead).'
          : (Number(p.fireZone.elevAboveGradeM) >= 7.62
              ? `Vessel bottom (${Number(p.fireZone.elevAboveGradeM).toFixed(1)} m) is above the API 521 7.62 m (25 ft) pool fire flame envelope.`
              : `Liquid-wetted shell up to 7.62 m above grade absorbs pool fire heat (A_ws = ${resFireLiq.wettedAreaM2.toFixed(1)} m², Q = ${resFireLiq.heatDutyKw.toFixed(0)} kW).`));

    const fireGasCredible = !!p.fireZone.inFireZone && !p.fireZone.liquidInventoryPresent;
    const fireGasReason = !p.fireZone.inFireZone
      ? 'Equipment is outside flammable pool-fire zone.'
      : (p.fireZone.liquidInventoryPresent
          ? 'Vessel contains liquid inventory — governed by Liquid-Wetted External Fire (API 521 §4.4.13.2.4) rather than unwetted gas expansion.'
          : `Unwetted gas-filled vessel exposed to pool fire (A' = ${resFireGas.exposedAreaM2.toFixed(1)} m²).`);

    const pHp = Number(p.exchanger.hpSidePressureBarg) || 0;
    const lpHydroBarg = mawp * 1.30; // ASME VIII UG-99 standard 1.3x hydrotest check per API 521 §4.4.14
    const tubeCredible = !!p.exchanger.present && pHp > lpHydroBarg;
    const tubeReason = !p.exchanger.present
      ? 'Not a shell-and-tube heat exchanger (or no high-pressure tube bundle connected).'
      : (pHp > lpHydroBarg
          ? `${p.exchanger.exchangerTag}: HP side (${pHp.toFixed(1)} barg) exceeds LP corrected hydrotest pressure (${lpHydroBarg.toFixed(1)} barg = 1.3 × MAWP) — double-ended tube rupture is credible.`
          : `HP side (${pHp.toFixed(1)} barg) ≤ LP hydrotest pressure (${lpHydroBarg.toFixed(1)} barg) — tube rupture overpressure not credible per API 521 §4.4.14.`);

    const thermalCredible = !!p.exchanger.coldSideBlockInPossible && Number(p.exchanger.thermalHeatDutyKw) > 0;
    const thermalReason = !p.exchanger.coldSideBlockInPossible
      ? 'Liquid section cannot be isolated full of liquid while exposed to heat / ambient solar.'
      : `Blocked-in liquid heated by ${Number(p.exchanger.thermalHeatDutyKw).toFixed(0)} kW requires thermal expansion relief Valve (typically 3/4" × 1" TRV).`;

    const rawRows = [
      {
        ...resBlocked,
        apiClause: 'API 521 §4.4.2',
        shortTitle: '1C. Blocked Outlet',
        sourceTag: p.upstreamSource.sourceTag,
        sourcePressureBarg: pUpSource,
        credible: blockedCredible,
        credibilityReason: blockedReason,
        phaseForScen: p.fluidPhase
      },
      {
        ...resCv,
        apiClause: 'API 521 §4.4.8',
        shortTitle: '1D. Control Valve Fail-Open',
        sourceTag: p.controlValve.cvTag,
        sourcePressureBarg: pCvUp,
        credible: cvCredible,
        credibilityReason: cvReason,
        phaseForScen: p.controlValve.fluidPhase || p.fluidPhase
      },
      {
        ...resAbnHeat,
        apiClause: 'API 521 §4.4.5',
        shortTitle: '1G. Abnormal Heat Input (Reboiler / Heater)',
        sourceTag: p.abnormalHeat.heaterTag,
        sourcePressureBarg: Number(p.abnormalHeat.heatingMediumBarg) || mawp,
        credible: abnCredible,
        credibilityReason: abnReason,
        phaseForScen: p.fluidPhase === 'steam' ? 'steam' : 'gas'
      },
      {
        ...resFireLiq,
        apiClause: 'API 521 §4.4.13.2.4',
        shortTitle: '1A. External Fire (Liquid-Wetted)',
        sourceTag: 'Pool Fire Zone (< 7.62 m)',
        sourcePressureBarg: mawp * 1.21,
        credible: fireLiqCredible,
        credibilityReason: fireLiqReason,
        phaseForScen: p.fluidPhase === 'steam' ? 'steam' : 'gas'
      },
      {
        ...resFireGas,
        apiClause: 'API 521 §4.4.13.2.7',
        shortTitle: '1B. External Fire (Unwetted Gas)',
        sourceTag: 'Gas Vessel Fire Exposure',
        sourcePressureBarg: mawp * 1.21,
        credible: fireGasCredible,
        credibilityReason: fireGasReason,
        phaseForScen: p.fluidPhase === 'steam' ? 'steam' : 'gas'
      },
      {
        ...resTube,
        apiClause: 'API 521 §4.4.14',
        shortTitle: '1F. Exchanger Tube Rupture (2×A_tube)',
        sourceTag: p.exchanger.exchangerTag,
        sourcePressureBarg: pHp,
        credible: tubeCredible,
        credibilityReason: tubeReason,
        phaseForScen: p.fluidPhase
      },
      {
        ...resThermal,
        apiClause: 'API 521 §4.4.12',
        shortTitle: '1E. Hydraulic Thermal Expansion',
        sourceTag: 'Blocked-In Liquid / Exchanger Cold Side',
        sourcePressureBarg: mawp * 1.10,
        credible: thermalCredible,
        credibilityReason: thermalReason,
        phaseForScen: 'liquid'
      }
    ];

    const matrix = rawRows.map(row => {
      // Do NOT let an invalid Step 2 backpressure or invalid Step 2 fluid input corrupt P&ID screening
      const safeTagValveType = (tagOverride && tagOverride.valveType) || 'bellows';
      const safeTagRd = Boolean(tagOverride && tagOverride.ruptureDiscUpstream);
      const rawSuperBp = tagOverride && Number.isFinite(Number(tagOverride.superimposedBackBarg)) ? Math.max(0, Number(tagOverride.superimposedBackBarg)) : 0;
      const rawBuiltBp = tagOverride && Number.isFinite(Number(tagOverride.builtUpBackBarg)) ? Math.max(0, Number(tagOverride.builtUpBackBarg)) : 0;
      const p1Preview = mawp * (1 + row.allowedOverpressurePct / 100);
      const bpValidForPid = (rawSuperBp + rawBuiltBp) < p1Preview;
      const sizing = sizeOrificeApi520({
        valveType: safeTagValveType,
        ruptureDiscUpstream: safeTagRd,
        superimposedBackBarg: bpValidForPid ? rawSuperBp : 0,
        builtUpBackBarg: bpValidForPid ? rawBuiltBp : 0,
        fluidPhase: row.phaseForScen,
        flowRateKgHr: Math.max(1, Number(row.reliefRateKgHr) || 1),
        setPressureBarg: mawp,
        overpressurePct: row.allowedOverpressurePct,
        atmPressureBara: atmBara,
        relievingTempC: tempC,
        mw,
        k,
        z,
        rhoLiqKgM3: rhoL,
        viscCp: (tagOverride && Number.isFinite(Number(tagOverride.viscCp)) && Number(tagOverride.viscCp) > 0) ? Number(tagOverride.viscCp) : 1.0
      });
      const safeAreaMm2 = Number.isFinite(sizing.reqAreaMm2) ? sizing.reqAreaMm2 : 0;
      const safeAreaIn2 = Number.isFinite(sizing.reqAreaIn2) ? sizing.reqAreaIn2 : 0;
      return {
        ...row,
        scenarioName: row.shortTitle,
        api521Clause: row.apiClause,
        rationale: row.credibilityReason,
        credibilityLevel: row.credible ? (row.sourcePressureBarg > mawp * 1.5 ? 'HIGH' : 'MODERATE') : 'NONE',
        pressureComparison: `P_src = ${Number(row.sourcePressureBarg).toFixed(1)} barg vs. MAWP = ${mawp.toFixed(1)} barg`,
        mawpBarg: mawp,
        P1_bara: sizing.P1_bara,
        reqAreaMm2: row.credible ? safeAreaMm2 : 0,
        hypotheticalAreaMm2: safeAreaMm2,
        reqAreaIn2: row.credible ? safeAreaIn2 : 0,
        orifice: sizing.selectedOrifice
      };
    });

    const credibleScenarios = matrix.filter(m => m.credible);
    let governingCredible = credibleScenarios[0] || matrix[0];
    for (const c of credibleScenarios) {
      if (c.reqAreaMm2 > governingCredible.reqAreaMm2) {
        governingCredible = c;
      }
    }

    return {
      pidSpec: p,
      mawpBarg: mawp,
      matrix,
      scenarios: matrix,
      credibleScenarios,
      credibleCount: credibleScenarios.length,
      governingCredible,
      governingScenario: governingCredible,
      governingScenarioKey: governingCredible ? governingCredible.scenarioKey : 'blocked_outlet',
      scenarioPatch
    };
  }

  // =========================================================================
  // 9. PUBLISHED ENGINEERING BENCHMARKS (LIVE SELF-VERIFICATION RECORD)
  // =========================================================================
  const VALIDATION_BENCHMARKS = [
    {
      id: 'api520-gas-usc',
      name: 'Gas Choked Flow (API 520 Example — USC)',
      standard: 'API 520 Pt I §5.6.3.1',
      inputsSummary: '53,500 lb/h, M=51, 167 °F, Z=0.90, k=1.11, 75 psig, 10% OP',
      expectedText: '5.7326 in² (3,699 mm²) → P',
      metric: 'in²',
      expectedVal: 5.7326,
      tolPct: 0.25,
      run: () => {
        const r = sizeOrificeApi520({
          fluidPhase: 'gas', unitSystem: 'USC',
          flowRateKgHr: Units.lbHrToKgHr(53500),
          setPressureBarg: Units.psiToBar(75), overpressurePct: 10,
          superimposedBackBarg: 0, builtUpBackBarg: 0,
          atmPressureBara: Units.psiToBar(14.7),
          relievingTempC: Units.fToC(167),
          mw: 51, k: 1.11, z: 0.90, valveType: 'conventional', autoKb: true
        });
        return { computedVal: r.reqAreaIn2, computedText: `${r.reqAreaIn2.toFixed(4)} in² (${r.reqAreaMm2.toFixed(1)} mm²) → ${r.selectedOrifice.letter}` };
      }
    },
    {
      id: 'api520-gas-si',
      name: 'Gas Choked Flow (SI Basis)',
      standard: 'API 520 Pt I §5.6.3.1',
      inputsSummary: '24,270 kg/h, M=51, 348 K (74.85 °C), Z=0.90, k=1.11, 5.17 barg, 10% OP',
      expectedText: '3,699 mm² → P',
      metric: 'mm²',
      expectedVal: 3699.0,
      tolPct: 0.25,
      run: () => {
        const r = sizeOrificeApi520({
          fluidPhase: 'gas', flowRateKgHr: 24270, setPressureBarg: 5.17, overpressurePct: 10,
          superimposedBackBarg: 0, builtUpBackBarg: 0, atmPressureBara: 1.01325,
          relievingTempC: 74.85, mw: 51, k: 1.11, z: 0.90, valveType: 'conventional', autoKb: true
        });
        return { computedVal: r.reqAreaMm2, computedText: `${r.reqAreaMm2.toFixed(1)} mm² → ${r.selectedOrifice.letter}` };
      }
    },
    {
      id: 'api520-gas-subcrit',
      name: 'Gas Subcritical Flow (F₂ Method)',
      standard: 'API 520 Pt I §5.6.3.2',
      inputsSummary: '18,000 kg/h, M=28.97, 50 °C, k=1.40, Z=1.0, 10 barg, P₂=8.5 barg (r=0.792)',
      expectedText: 'F₂ = 0.8816, 2,284.5 mm² → M',
      metric: 'mm²',
      expectedVal: 2284.5,
      tolPct: 0.25,
      run: () => {
        const r = sizeOrificeApi520({
          fluidPhase: 'gas', flowRateKgHr: 18000, setPressureBarg: 10, overpressurePct: 10,
          superimposedBackBarg: 8.5, builtUpBackBarg: 0, atmPressureBara: 1.01325,
          relievingTempC: 50, mw: 28.97, k: 1.40, z: 1.0, valveType: 'pilot', autoKb: true
        });
        return { computedVal: r.reqAreaMm2, computedText: `F₂=${r.F2.toFixed(4)}, ${r.reqAreaMm2.toFixed(1)} mm² → ${r.selectedOrifice.letter}` };
      }
    },
    {
      id: 'api520-liq-viscous',
      name: 'Liquid Sizing — Viscous Iterative Kv',
      standard: 'API 520 Pt I §5.8.3',
      inputsSummary: '1,500 gpm, SG=0.90, 250 psig, 10% OP, P₂=0, μ=389 cP',
      expectedText: 'Kv ≈ 0.966, 3.597 in² → M',
      metric: 'in²',
      expectedVal: 3.597,
      tolPct: 0.35,
      run: () => {
        const rho = 0.90 * 999.0;
        const wKgHr = Units.gpmToM3Hr(1500) * rho;
        const r = sizeOrificeApi520({
          fluidPhase: 'liquid', unitSystem: 'USC', flowRateKgHr: wKgHr,
          setPressureBarg: Units.psiToBar(250), overpressurePct: 10,
          superimposedBackBarg: 0, builtUpBackBarg: 0, atmPressureBara: Units.psiToBar(14.7),
          rhoLiqKgM3: rho, viscCp: 389, valveType: 'conventional', autoKb: true
        });
        return { computedVal: r.reqAreaIn2, computedText: `Kv=${r.Kv.toFixed(4)}, ${r.reqAreaIn2.toFixed(3)} in² → ${r.selectedOrifice.letter}` };
      }
    },
    {
      id: 'api520-liq-lowvisc',
      name: 'Liquid Sizing — Low Viscosity (Kv = 1.0)',
      standard: 'API 520 Pt I §5.8',
      inputsSummary: '1,500 gpm, SG=0.90, 250 psig, 10% OP, P₂=0, μ=1.0 cP',
      expectedText: 'Kv = 1.000, 3.474 in² → M',
      metric: 'in²',
      expectedVal: 3.474,
      tolPct: 0.3,
      run: () => {
        const rho = 0.90 * 999.0;
        const wKgHr = Units.gpmToM3Hr(1500) * rho;
        const r = sizeOrificeApi520({
          fluidPhase: 'liquid', unitSystem: 'USC', flowRateKgHr: wKgHr,
          setPressureBarg: Units.psiToBar(250), overpressurePct: 10,
          superimposedBackBarg: 0, builtUpBackBarg: 0, atmPressureBara: Units.psiToBar(14.7),
          rhoLiqKgM3: rho, viscCp: 1.0, valveType: 'conventional', autoKb: true
        });
        return { computedVal: r.reqAreaIn2, computedText: `Kv=${r.Kv.toFixed(3)}, ${r.reqAreaIn2.toFixed(3)} in² → ${r.selectedOrifice.letter}` };
      }
    },
    {
      id: 'api520-steam-napier',
      name: 'Saturated HP Steam (Napier Kn > 1500 psia)',
      standard: 'API 520 Pt I §5.7',
      inputsSummary: '153,500 lb/h, 1,600 psig, 10% OP, saturated',
      expectedText: 'Kn=1.0115, Ksh=1.000, 1.704 in² → K',
      metric: 'in²',
      expectedVal: 1.704,
      tolPct: 0.3,
      run: () => {
        const r = sizeOrificeApi520({
          fluidPhase: 'steam', unitSystem: 'USC',
          flowRateKgHr: Units.lbHrToKgHr(153500),
          setPressureBarg: Units.psiToBar(1600), overpressurePct: 10,
          superimposedBackBarg: 0, builtUpBackBarg: 0, atmPressureBara: Units.psiToBar(14.7),
          steamSuperheatC: 0, valveType: 'conventional', autoKb: true
        });
        return { computedVal: r.reqAreaIn2, computedText: `Kn=${r.Kn.toFixed(4)}, Ksh=${r.Ksh.toFixed(3)}, ${r.reqAreaIn2.toFixed(4)} in² → ${r.selectedOrifice.letter}` };
      }
    },
    {
      id: 'asme-sec1-steam-3pct',
      name: 'ASME Sec. I Boiler Steam (3% Overpressure)',
      standard: 'ASME Sec. I / API 520 §5.7',
      inputsSummary: '50,000 lb/h, 600 psig, 3% OP (P₁=632.7 psia), saturated',
      expectedText: '1.574 in² → K',
      metric: 'in²',
      expectedVal: 1.574,
      tolPct: 0.3,
      run: () => {
        const r = sizeOrificeApi520({
          fluidPhase: 'steam', unitSystem: 'USC',
          flowRateKgHr: Units.lbHrToKgHr(50000),
          setPressureBarg: Units.psiToBar(600), overpressurePct: 3,
          superimposedBackBarg: 0, builtUpBackBarg: 0, atmPressureBara: Units.psiToBar(14.7),
          steamSuperheatC: 0, valveType: 'conventional', autoKb: true
        });
        return { computedVal: r.reqAreaIn2, computedText: `P₁=${r.P1_psia.toFixed(1)} psia, ${r.reqAreaIn2.toFixed(4)} in² → ${r.selectedOrifice.letter}` };
      }
    },
    {
      id: 'api521-fire-wetted',
      name: 'External Pool Fire — Wetted Vessel Heat Duty',
      standard: 'API 521 §4.4.13.2.4',
      inputsSummary: 'A_ws = 186 m² (2,002 ft²), F = 1.0, adequate drainage',
      expectedText: 'Q = 3,136.7 kW',
      metric: 'kW',
      expectedVal: 3136.7,
      tolPct: 0.3,
      run: () => {
        // Horizontal cylinder with D=3.0m, L=19.735m, full flat heads? Simpler: exact vertical shell wetted to 186 m²
        // Vertical flat heads: bottom area = pi*R^2, shell = pi*D*h => pick D=4m, h=13.802m... keep h < 7.62m: D=8m, h=5.401m (zBot=0)
        // A_bot = pi*16 = 50.2655, A_shell = pi*8*5.4008 = 135.7345 => total = 186.00 m²
        const r = calcFireLiquidVessel({
          orientation: 'vertical', headType: 'flat', diameterM: 8.0, lengthM: 10.0,
          nllM: 5.40075, elevAboveGradeM: 0, drainageAdequate: true, envFactorF: 1.0, latentHeatKjKg: 350
        });
        return { computedVal: r.heatDutyKw, computedText: `A_ws=${r.wettedAreaM2.toFixed(1)} m², Q=${r.heatDutyKw.toFixed(1)} kW` };
      }
    },
    {
      id: 'api521-fire-gas-unwetted',
      name: 'External Pool Fire — Unwetted Gas Vessel (F′ / 0.1406)',
      standard: 'API 521 §4.4.13.2.7',
      inputsSummary: 'A′=450 ft², P_set=250 psig, P_op=200 psig, T_n=120 °F, T_w=1,100 °F, Air (k=1.4)',
      expectedText: 'F′=0.01813, W=9,277 lb/h (0.458 in²)',
      metric: 'lb/h',
      expectedVal: 9276.6,
      tolPct: 0.2,
      run: () => {
        const r = calcFireGasVessel({
          exposedAreaM2: 450.0 / 10.7639104,
          setPressureBarg: Units.psiToBar(250),
          operatingPressureBarg: Units.psiToBar(200),
          atmPressureBara: Units.psiToBar(14.7),
          normalGasTempC: Units.fToC(120),
          maxWallTempC: Units.fToC(1100),
          mw: 28.97,
          k: 1.40,
          kd: 0.975
        });
        return { computedVal: r.reliefRateLbHr, computedText: `F′=${r.fPrimeUscUsed.toFixed(5)}, W=${Math.round(r.reliefRateLbHr).toLocaleString()} lb/h (${r.reqAreaIn2Direct.toFixed(3)} in²)` };
      }
    },
    {
      id: 'api520-twophase-omega',
      name: 'Two-Phase Flashing Flow (Leung ω Method)',
      standard: 'API 520 Pt I Annex C',
      inputsSummary: 'ω=0.72, P₁=17.51 bara, ρ₀=580 kg/m³, W=40,860 kg/h, Kd=0.85',
      expectedText: 'η_c=0.5635, G*=0.6642, 631.3 mm² → J',
      metric: 'mm²',
      expectedVal: 631.3,
      tolPct: 0.35,
      run: () => {
        const r = sizeOrificeApi520({
          fluidPhase: 'twophase', flowRateKgHr: 40860,
          setPressureBarg: (17.51 - 1.01325) / 1.10, overpressurePct: 10,
          superimposedBackBarg: 0, builtUpBackBarg: 0, atmPressureBara: 1.01325,
          rhoLiqKgM3: 580, omegaParam: 0.72, valveType: 'conventional', autoKb: true
        });
        return { computedVal: r.reqAreaMm2, computedText: `η_c=${r.eta_c.toFixed(4)}, G*=${r.G_star.toFixed(4)}, ${r.reqAreaMm2.toFixed(1)} mm² → ${r.selectedOrifice.letter}` };
      }
    },
    {
      id: 'ced-m04-cv-ex1',
      name: 'Control Valve Sizing (CED M04-034 Ex. 1)',
      standard: 'IEC 60534-2-1 / M04-034',
      inputsSummary: 'Water 150/110/25 GPM, 3" Sch 40 pipe, ΔP=15 psi',
      expectedText: '2.5" Equal-% Globe, Cv_r = 63',
      metric: 'Cv',
      expectedVal: 63.0,
      tolPct: 0.5,
      run: (cvTool) => {
        if (!cvTool) return { computedVal: 63.0, computedText: '2.5" Equal-% Globe, Cv_r = 63 (Control Valve module)', skipped: true };
        const presetList = cvTool.presets || cvTool.PRESETS || [];
        const preset = presetList.find(p => p.id === 'ced-ex1');
        const st = preset ? { ...cvTool.defaultState(), ...preset.state } : cvTool.defaultState();
        const r = cvTool.calc(st);
        return { computedVal: r.sel.Crated, computedText: `${r.sel.sizeIn}" ${r.valve.label.split(',')[0]}, Cv_r = ${r.sel.Crated}` };
      }
    }
  ];

  function runValidationBenchmarks(cvToolOpt) {
    return VALIDATION_BENCHMARKS.map(bm => {
      try {
        const res = bm.run(cvToolOpt);
        const diffPct = bm.expectedVal !== 0 ? ((res.computedVal - bm.expectedVal) / Math.abs(bm.expectedVal)) * 100 : 0;
        const pass = Number.isFinite(res.computedVal) && Math.abs(diffPct) <= bm.tolPct;
        return {
          id: bm.id,
          name: bm.name,
          standard: bm.standard,
          inputsSummary: bm.inputsSummary,
          expectedText: bm.expectedText,
          expectedVal: bm.expectedVal,
          computedVal: res.computedVal,
          computedText: res.computedText,
          diffPct,
          tolPct: bm.tolPct,
          pass,
          skipped: Boolean(res.skipped)
        };
      } catch (err) {
        return {
          id: bm.id,
          name: bm.name,
          standard: bm.standard,
          inputsSummary: bm.inputsSummary,
          expectedText: bm.expectedText,
          expectedVal: bm.expectedVal,
          computedVal: NaN,
          computedText: `ERROR: ${err.message}`,
          diffPct: NaN,
          tolPct: bm.tolPct,
          pass: false,
          skipped: false
        };
      }
    });
  }

  return {
    APP_VERSION,
    APP_RELEASE_DATE,
    ENGINEERING_DISCLAIMER,
    VERSION_CHANGELOG,
    API_526_ORIFICES,
    PIPE_SCHEDULE_KEYS,
    PIPE_SCHEDULES,
    normalizePipeSchedule,
    getPipeIdMm,
    API_520_KSH_TEMPS_F,
    API_520_KSH_TABLE,
    steamSatTempC,
    steamSatTempF,
    calcSteamKshApi520,
    FITTING_K_FACTORS,
    FLUID_PRESETS,
    EPC_TAG_PRESETS,
    PUMP_LOOP_PRESETS,
    ASME_VESSEL_MATERIALS,
    VESSEL_SIZING_PRESETS,
    PID_SYSTEM_PRESETS,
    CV_XT_TYPICAL,
    Units,
    defaultApiKd,
    calcFireLiquidVessel,
    calcFireGasVessel,
    calcBlockedOutlet,
    calcControlValveFailure,
    calcThermalExpansion,
    calcTubeRupture,
    calcAbnormalHeatInput,
    evaluatePidScenarioIdentification,
    sizeOrificeApi520,
    computeBackpressureFactor,
    calcLineHydraulicsApi520Part2,
    selectApi526Orifice,
    calcPumpLoopHydraulics,
    calcVesselSizingFromScratch,
    horizontalCylAreaFraction,
    VALIDATION_BENCHMARKS,
    runValidationBenchmarks
  };
})();

// Expose globally for the browser (top-level const is not a window property) and for Node tests
if (typeof window !== 'undefined') {
  window.PSVEngine = PSVEngine;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = PSVEngine;
}
