/**
 * PSVCalc Pro v2.4.0 — Published Benchmark & Strict Engineering Validation Suite
 * Run: node tests/validation_benchmarks.js
 */
const assert = require('assert');
const path = require('path');

const E = require(path.join(__dirname, '..', 'engine.js'));

// Load Control Valve module cleanly so benchmark #10 (CED M04-034) executes live (not skipped)
let cvTool = null;
global.window = {
  PSVEngine: E,
  PSVTools: {
    register(tool) {
      if (tool && tool.id === 'control-valve') cvTool = tool;
    },
    get(id) {
      return id === 'control-valve' ? cvTool : null;
    }
  }
};
require(path.join(__dirname, '..', 'tools', 'control-valve.js'));

let passed = 0;
let failed = 0;
function check(name, fn) {
  try {
    fn();
    passed++;
    console.log(`PASS  ${name}`);
  } catch (err) {
    failed++;
    console.error(`FAIL  ${name} — ${err.message}`);
  }
}

// ---------------------------------------------------------------------------
// 1. Live 11-Case Published Benchmark Suite
// ---------------------------------------------------------------------------
check('Suite metadata & version v2.5.0 exported', () => {
  assert.strictEqual(E.APP_VERSION, '2.5.0');
  assert.ok(typeof E.ENGINEERING_DISCLAIMER === 'string' && E.ENGINEERING_DISCLAIMER.length > 60);
  assert.ok(Array.isArray(E.VERSION_CHANGELOG) && E.VERSION_CHANGELOG.length >= 4);
});

const bmResults = E.runValidationBenchmarks(cvTool);
check('Benchmark suite returns 11 live (unskipped) reference cases', () => {
  assert.strictEqual(bmResults.length, 11);
  assert.strictEqual(bmResults.filter(r => r.skipped).length, 0, 'Expected zero skipped benchmarks');
});

for (const bm of bmResults) {
  check(`Benchmark [${bm.id}] ${bm.name} (${bm.computedText}, dev ${bm.diffPct.toFixed(2)}%)`, () => {
    assert.ok(bm.pass, `Expected ${bm.expectedText} within ±${bm.tolPct}%, got ${bm.computedText} (dev ${bm.diffPct}%)`);
  });
}

// ---------------------------------------------------------------------------
// 2. Strict Validation (No Silent Clamping, No NaN × T, Accurate Error Codes)
// ---------------------------------------------------------------------------
const baseGas = {
  fluidPhase: 'gas', flowRateKgHr: 28450, setPressureBarg: 22.5, overpressurePct: 10,
  superimposedBackBarg: 1.5, builtUpBackBarg: 1.0, atmPressureBara: 1.01325,
  relievingTempC: 68, mw: 38.5, k: 1.29, z: 0.88, valveType: 'bellows', autoKb: true
};

check('Bug #1: Gas backpressure > relieving pressure (P2=25 barg vs Pset=22.5 barg) returns DP_NON_POSITIVE', () => {
  const r = E.sizeOrificeApi520({ ...baseGas, superimposedBackBarg: 25.0, builtUpBackBarg: 1.0 });
  assert.strictEqual(r.isValid, false);
  assert.strictEqual(r.invalidCode, 'DP_NON_POSITIVE');
  assert.strictEqual(r.reqAreaMm2, null);
  assert.strictEqual(r.selectedOrifice.letter, 'INVALID');
  assert.ok(/backpressure/i.test(r.warnings.join(' ')));
});

check('Bug #1: Liquid, Steam, and Two-Phase all reject P2 >= P1 cleanly', () => {
  const liq = E.sizeOrificeApi520({ fluidPhase: 'liquid', flowRateKgHr: 50000, setPressureBarg: 10, overpressurePct: 10, superimposedBackBarg: 12, builtUpBackBarg: 0, rhoLiqKgM3: 800, viscCp: 1, valveType: 'conventional', autoKb: true });
  const stm = E.sizeOrificeApi520({ fluidPhase: 'steam', flowRateKgHr: 10000, setPressureBarg: 10, overpressurePct: 10, superimposedBackBarg: 12, builtUpBackBarg: 0, steamSuperheatC: 0, valveType: 'conventional', autoKb: true });
  const tp = E.sizeOrificeApi520({ fluidPhase: 'twophase', flowRateKgHr: 20000, setPressureBarg: 10, overpressurePct: 10, superimposedBackBarg: 12, builtUpBackBarg: 0, rhoLiqKgM3: 600, omegaParam: 0.8, valveType: 'conventional', autoKb: true });
  for (const r of [liq, stm, tp]) {
    assert.strictEqual(r.isValid, false);
    assert.strictEqual(r.invalidCode, 'DP_NON_POSITIVE');
    assert.strictEqual(r.selectedOrifice.letter, 'INVALID');
  }
});

check('Bug #2: T1 = -300 °C (< absolute zero) returns INVALID_TEMPERATURE and NEVER "NaN × T"', () => {
  const r = E.sizeOrificeApi520({ ...baseGas, relievingTempC: -300 });
  assert.strictEqual(r.isValid, false);
  assert.strictEqual(r.invalidCode, 'INVALID_TEMPERATURE');
  assert.strictEqual(r.selectedOrifice.letter, 'INVALID');
  assert.ok(!String(r.selectedOrifice.letter).includes('NaN'));
  assert.ok(!String(r.selectedOrifice.inletOutFlange).includes('NaN'));
  assert.ok(/absolute zero/i.test(r.warnings.join(' ')));
  assert.ok(!/backpressure/i.test(r.warnings.join(' ')), 'Must NOT misreport ΔP ≤ 0 for invalid temperature');
});

check('Bug #2: M = 0, k = 0.9, k = 1.0, Z = 0 all return specific fluid invalid codes (not DP_NON_POSITIVE)', () => {
  for (const [patch, expectedCode] of [
    [{ mw: 0 }, 'INVALID_MW'],
    [{ mw: -10 }, 'INVALID_MW'],
    [{ k: 0.9 }, 'INVALID_K'],
    [{ k: 1.0 }, 'INVALID_K'],
    [{ z: 0 }, 'INVALID_Z']
  ]) {
    const r = E.sizeOrificeApi520({ ...baseGas, ...patch });
    assert.strictEqual(r.isValid, false, `Expected invalid for ${JSON.stringify(patch)}`);
    assert.strictEqual(r.invalidCode, expectedCode);
    assert.strictEqual(r.selectedOrifice.letter, 'INVALID');
  }
});

check('Bug #3: No silent clamping on W <= 0, W = NaN, P_set <= 0, negative backpressure, bad Kd, or bad vendor area', () => {
  for (const patch of [
    { flowRateKgHr: 0 },
    { flowRateKgHr: -500 },
    { flowRateKgHr: NaN },
    { setPressureBarg: 0 },
    { setPressureBarg: -5 },
    { overpressurePct: 0 },
    { superimposedBackBarg: -1 },
    { builtUpBackBarg: -0.5 },
    { kdOverride: 0 },
    { kdOverride: 1.2 },
    { sizingBasis: 'vendor', vendorActualAreaMm2: 0 }
  ]) {
    const r = E.sizeOrificeApi520({ ...baseGas, ...patch });
    assert.strictEqual(r.isValid, false, `Expected invalid for ${JSON.stringify(patch)}`);
    assert.strictEqual(r.reqAreaMm2, null);
    assert.strictEqual(r.selectedOrifice.letter, 'INVALID');
  }
});

check('selectApi526Orifice(NaN) & selectApi526Orifice(-5) return INVALID (never "NaN × T")', () => {
  for (const bad of [NaN, null, undefined, 0, -10, Infinity]) {
    const o = E.selectApi526Orifice(bad);
    assert.strictEqual(o.letter, 'INVALID');
    assert.ok(!String(o.letter).includes('NaN'));
  }
});

// ---------------------------------------------------------------------------
// 3. Operating Pressure Margin Warnings & Engineering Features
// ---------------------------------------------------------------------------
check('Bug #4: Operating pressure warnings fire at P_op >= P_set and >90% (spring) / >95% (pilot)', () => {
  const eq = E.sizeOrificeApi520({ ...baseGas, operatingPressureBarg: 22.5, valveType: 'conventional' });
  assert.ok(eq.warnings.some(w => /equals or exceeds|lift continuously/i.test(w)));

  const hiSpring = E.sizeOrificeApi520({ ...baseGas, operatingPressureBarg: 21.0, valveType: 'bellows' }); // 93.3%
  assert.ok(hiSpring.warnings.some(w => /90%/.test(w)));

  const okPilot = E.sizeOrificeApi520({ ...baseGas, operatingPressureBarg: 21.0, valveType: 'pilot' }); // 93.3% < 95%
  assert.ok(!okPilot.warnings.some(w => /90%|95%/.test(w)));

  const hiPilot = E.sizeOrificeApi520({ ...baseGas, operatingPressureBarg: 21.8, valveType: 'pilot' }); // 96.9% > 95%
  assert.ok(hiPilot.warnings.some(w => /95%/.test(w)));
});

check('Gap #1: 3% ASME Sec. I and custom 12.5% overpressure compute exact P1', () => {
  const r3 = E.sizeOrificeApi520({ ...baseGas, overpressurePct: 3 });
  assert.ok(Math.abs(r3.P1_bara - (22.5 * 1.03 + 1.01325)) < 1e-6);
  const r125 = E.sizeOrificeApi520({ ...baseGas, overpressurePct: 12.5 });
  assert.ok(Math.abs(r125.P1_bara - (22.5 * 1.125 + 1.01325)) < 1e-6);
});

check('Gap #2: Custom Kd override & Vendor-Rated Actual Area mode work (adequate & undersized)', () => {
  const def = E.sizeOrificeApi520({ ...baseGas });
  const customKd = E.sizeOrificeApi520({ ...baseGas, kdOverride: 0.878 });
  assert.strictEqual(customKd.kdIsCustom, true);
  assert.ok(Math.abs(customKd.reqAreaMm2 / def.reqAreaMm2 - (0.975 / 0.878)) < 1e-4);

  const vendorOk = E.sizeOrificeApi520({ ...baseGas, sizingBasis: 'vendor', kdOverride: 0.878, vendorActualAreaMm2: 1500, vendorModel: 'Crosby JOS-E 4M6' });
  assert.strictEqual(vendorOk.sizingBasis, 'vendor');
  assert.strictEqual(vendorOk.selectedOrifice.isVendorRated, true);
  assert.strictEqual(vendorOk.selectedOrifice.areaMm2, 1500);
  assert.ok(!vendorOk.warnings.some(w => /smaller than required/i.test(w)));

  const vendorSmall = E.sizeOrificeApi520({ ...baseGas, sizingBasis: 'vendor', kdOverride: 0.878, vendorActualAreaMm2: 500, vendorModel: 'Small-Valve' });
  assert.ok(vendorSmall.warnings.some(w => /smaller than required/i.test(w)));
});

check('Gap #5: Steam P1 > 3,200 psia emits critical-point validity warning', () => {
  const r = E.sizeOrificeApi520({
    fluidPhase: 'steam', unitSystem: 'USC',
    flowRateKgHr: 50000, setPressureBarg: 215, overpressurePct: 10,
    superimposedBackBarg: 0, builtUpBackBarg: 0, atmPressureBara: 1.01325,
    steamSuperheatC: 0, valveType: 'conventional', autoKb: true
  });
  assert.ok(r.P1_psia > 3200);
  assert.ok(r.warnings.some(w => /3,200 psia/i.test(w)));
});

check('Bug #5: USC step-by-step equation trace displays psia, in², gpm, and C_USC', () => {
  const rGas = E.sizeOrificeApi520({ ...baseGas, unitSystem: 'USC' });
  const txtGas = rGas.steps.map(s => `${s.formula} ${s.substitution} ${s.result}`).join(' ');
  assert.ok(txtGas.includes('psia') && txtGas.includes('in²') && txtGas.includes('C_USC'));

  const rLiq = E.sizeOrificeApi520({
    fluidPhase: 'liquid', unitSystem: 'USC', flowRateKgHr: 40000, setPressureBarg: 10, overpressurePct: 10,
    superimposedBackBarg: 1, builtUpBackBarg: 0.5, rhoLiqKgM3: 850, viscCp: 10, valveType: 'bellows', autoKb: true
  });
  const txtLiq = rLiq.steps.map(s => `${s.formula} ${s.substitution} ${s.result}`).join(' ');
  assert.ok(txtLiq.includes('gpm') && txtLiq.includes('in²'));
});

check('Bug #5: Two-phase result exposes omegaUsed, eta_c, G_star, G_kg_s_m2 cleanly', () => {
  const rTp = E.sizeOrificeApi520({
    fluidPhase: 'twophase', flowRateKgHr: 40860, setPressureBarg: 15, overpressurePct: 10,
    superimposedBackBarg: 0, builtUpBackBarg: 0, rhoLiqKgM3: 580, omegaParam: 0.72, valveType: 'conventional', autoKb: true
  });
  assert.ok(Number.isFinite(rTp.omegaUsed) && rTp.omegaUsed > 0);
  assert.ok(Number.isFinite(rTp.eta_c) && rTp.eta_c > 0 && rTp.eta_c < 1);
  assert.ok(Number.isFinite(rTp.G_star) && rTp.G_star > 0);
  assert.ok(Number.isFinite(rTp.G_kg_s_m2) && rTp.G_kg_s_m2 > 0);
});

check('P&ID Scenario Identifier & Line Hydraulics stay fault-isolated on invalid Step 2 inputs', () => {
  const badTag = { ...E.EPC_TAG_PRESETS[0], superimposedBackBarg: 99, relievingTempC: -300 };
  const s = E.sizeOrificeApi520(badTag);
  assert.strictEqual(s.isValid, false);
  const h = E.calcLineHydraulicsApi520Part2(badTag, s);
  assert.ok(h && h.inlet && h.outlet);
  const pid = E.evaluatePidScenarioIdentification(E.PID_SYSTEM_PRESETS[0], badTag);
  assert.ok(pid && Array.isArray(pid.scenarios) && pid.scenarios.length === 7);
});

// ---------------------------------------------------------------------------
// 4. v2.5.0 API 520 / API 521 Engineering Accuracy Checks
// ---------------------------------------------------------------------------
check('v2.5.0 #1: Gas-filled fire uses USC 0.1406 (matching SI 0.2772) and enforces F\' >= 0.01 floor', () => {
  const g = E.calcFireGasVessel({ exposedAreaM2: 450 / 10.7639104, setPressureBarg: 250 / 14.5037738, operatingPressureBarg: 200 / 14.5037738, atmPressureBara: 14.696 / 14.5037738, normalGasTempC: (120 - 32) * 5 / 9, maxWallTempC: (1100 - 32) * 5 / 9, mw: 28.97, k: 1.40 });
  assert.ok(Math.abs(g.reliefRateLbHr - 9276.6) / 9276.6 < 0.005, `Expected ~9276.6 lb/h, got ${g.reliefRateLbHr}`);
  assert.ok(Math.abs(g.reqAreaIn2Direct - 0.458) / 0.458 < 0.01, `Expected ~0.458 in², got ${g.reqAreaIn2Direct}`);
  const gMin = E.calcFireGasVessel({ exposedAreaM2: 40, setPressureBarg: 20, operatingPressureBarg: 16, normalGasTempC: 390, maxWallTempC: 593, mw: 28, k: 1.4 });
  assert.strictEqual(gMin.fPrimeMinApplied, true);
  assert.strictEqual(gMin.fPrimeUscUsed, 0.01);
});

check('v2.5.0 #2: Conventional PSV checks built-up + variable superimposed only and computes CDTP = P_set - P_bs,const', () => {
  // P_set=10, P_bs,const=2.0 (20%), P_bs,var=0.5, P_bu=0.4 -> Total=29%, Var+BU=9% <= 10% OP -> PASSES conventional, CDTP=8.0
  const okConv = E.sizeOrificeApi520({ ...baseGas, setPressureBarg: 10, overpressurePct: 10, operatingPressureBarg: 8, valveType: 'conventional', superimposedBackConstBarg: 2.0, superimposedBackBarg: 0.5, builtUpBackBarg: 0.4 });
  assert.strictEqual(okConv.isValid, true);
  assert.ok(Math.abs(okConv.cdtpBarg - 8.0) < 1e-6);
  assert.ok(Math.abs(okConv.varPlusBuiltBackPctOfSet - 9.0) < 1e-6);
  assert.ok(Math.abs(okConv.backpressurePctOfSet - 29.0) < 1e-6);
  assert.ok(!okConv.warnings.some(w => /Built-up \+ variable superimposed backpressure/i.test(w)), 'Should NOT warn when Var+BU=9% <= 10%');

  // P_bs,var=0.8, P_bu=0.4 -> Var+BU=12% > 10% -> WARNS
  const warnConv = E.sizeOrificeApi520({ ...baseGas, setPressureBarg: 10, overpressurePct: 10, operatingPressureBarg: 8, valveType: 'conventional', superimposedBackConstBarg: 2.0, superimposedBackBarg: 0.8, builtUpBackBarg: 0.4 });
  assert.ok(warnConv.warnings.some(w => /Built-up \+ variable superimposed backpressure/i.test(w)));

  // P_bs,const >= P_set on conventional -> INVALID_CDTP
  const badCdtp = E.sizeOrificeApi520({ ...baseGas, setPressureBarg: 10, overpressurePct: 10, operatingPressureBarg: 8, valveType: 'conventional', superimposedBackConstBarg: 10.5, superimposedBackBarg: 0, builtUpBackBarg: 0 });
  assert.strictEqual(badCdtp.isValid, false);
  assert.strictEqual(badCdtp.invalidCode, 'INVALID_CDTP');

  // Hydraulics Step 3 conventional limit also uses Var+BU (not total)
  const hydOk = E.calcLineHydraulicsApi520Part2(okConv, { ...baseGas, setPressureBarg: 10, valveType: 'conventional', superimposedBackConstBarg: 2.0, superimposedBackBarg: 0.3, inletNps: '6"', outletNps: '8"', outletLengthM: 5, outletFittingsK: 1.0 });
  assert.ok(hydOk.outlet.totalBackPctOfSet > 20 && hydOk.outlet.varPlusBuiltBackPctOfSet < 10 && hydOk.outlet.passesBackpressure === true);
});

check('v2.5.0 #4: Abnormal heat clean-exchanger/wide-open valve duty basis works cleanly', () => {
  const abn = E.calcAbnormalHeatInput({ dutyBasis: 'clean_valve_limited', maxCleanValveDutyKw: 2200, creditedCondenserDutyKw: 400, latentHeatKjKg: 360 });
  assert.strictEqual(abn.dutyBasis, 'clean_valve_limited');
  assert.strictEqual(abn.netHeatDutyKw, 1800);
  assert.ok(Math.abs(abn.reliefRateKgHr - 18000) < 1e-6);
});

check('v2.5.0 #5 & #7: Tube rupture supports flashing liquid (Leung omega), editable Cd, and LP liquid-full displacement + dynamic warning', () => {
  const trFlash = E.calcTubeRupture({ hpFluidPhase: 'flashing', tubeIdMm: 15.7, hpPressureBarg: 95, lpSetPressureBarg: 15, dischargeCoeffCd: 0.85, omegaHp: 1.2, rhoHpKgM3: 650, lpSideLiquidFull: true, rhoLpKgM3: 880 });
  assert.ok(trFlash.reliefRateKgHr > 0 && trFlash.G_flashingKgM2s > 0 && trFlash.Cd === 0.85);
  assert.ok(trFlash.displacedLpVolM3Hr > 0 && trFlash.displacedLpLiquidKgHr > 0);
  assert.ok(/Dynamic Surge Warning/i.test(trFlash.dynamicWarning));
  const trCd60 = E.calcTubeRupture({ hpFluidPhase: 'liquid', tubeIdMm: 15.7, hpPressureBarg: 50, lpSetPressureBarg: 10, dischargeCoeffCd: 0.60, rhoHpKgM3: 800 });
  const trCd90 = E.calcTubeRupture({ hpFluidPhase: 'liquid', tubeIdMm: 15.7, hpPressureBarg: 50, lpSetPressureBarg: 10, dischargeCoeffCd: 0.90, rhoHpKgM3: 800 });
  assert.ok(Math.abs(trCd90.reliefRateKgHr / trCd60.reliefRateKgHr - 1.5) < 1e-6);
});

check('v2.5.0 #9: Wetted fire emits near-critical warning for lambda < 115 kJ/kg and clears at 115 kJ/kg', () => {
  const fLow = E.calcFireLiquidVessel({ diameterM: 2, lengthM: 6, nllM: 1.2, elevAboveGradeM: 1, latentHeatKjKg: 80 });
  assert.ok(fLow.nearCriticalWarning && /115 kJ\/kg/.test(fLow.nearCriticalWarning));
  const fOk = E.calcFireLiquidVessel({ diameterM: 2, lengthM: 6, nllM: 1.2, elevAboveGradeM: 1, latentHeatKjKg: 115 });
  assert.strictEqual(fOk.nearCriticalWarning, '');
});

console.log(`\n${passed}/${passed + failed} validation benchmark & guard checks passed.`);
process.exit(failed === 0 ? 0 : 1);
