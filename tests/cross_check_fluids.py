#!/usr/bin/env python3
"""
Independent open-source cross-check of PSVCalc Pro's API 520 Part I solver
against Caleb Bell's `fluids` library (`pip install fluids`).

Usage:
    python3 tests/cross_check_fluids.py

Note: This script is an optional third-party verification utility for CI /
peer review environments with `fluids` installed. The core zero-dependency
benchmark suite lives in `tests/validation_benchmarks.js`.
"""

import json
import os
import subprocess
import sys

try:
    from fluids.safety_valve import API520_A_g, API520_A_steam, API520_N, API520_SH
except ImportError:
    print(
        "SKIP: Optional package `fluids` is not installed.\n"
        "Install with `pip install fluids` to run independent Python cross-checks."
    )
    sys.exit(0)

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def run_engine(payload: dict) -> dict:
    js = (
        f"const E = require({json.dumps(os.path.join(REPO_ROOT, 'engine.js'))});"
        f"const r = E.sizeOrificeApi520({json.dumps(payload)});"
        "console.log(JSON.stringify({ reqAreaMm2: r.reqAreaMm2, P1_bara: r.P1_bara, P2_bara: r.P2_bara, Kn: r.Kn, Ksh: r.Ksh }));"
    )
    out = subprocess.check_output(["node", "-e", js], text=True)
    return json.loads(out.strip())


def assert_close(label: str, got: float, ref: float, tol_pct: float = 0.5) -> None:
    diff_pct = abs(got - ref) / abs(ref) * 100.0
    status = "PASS" if diff_pct <= tol_pct else "FAIL"
    print(f"{status}  {label:42s}  PSVCalc={got:10.3f}  fluids={ref:10.3f}  diff={diff_pct:.3f}%")
    if diff_pct > tol_pct:
        sys.exit(1)


def main() -> None:
    # 1. Critical gas/vapor (air, k=1.4, MW=28.97, Z=1.0, T=300 K, P1=10 bar, P2=1 bar)
    r_crit = run_engine({
        "fluidPhase": "gas", "flowRateKgHr": 10000,
        "setPressureBarg": (10.0 - 1.01325) / 1.1, "overpressurePct": 10,
        "superimposedBackBarg": 0, "builtUpBackBarg": 0, "atmPressureBara": 1.01325,
        "relievingTempC": 26.85, "mw": 28.97, "k": 1.4, "z": 1.0,
        "valveType": "conventional", "autoKb": True,
    })
    a_ref_crit_mm2 = API520_A_g(
        m=10000 / 3600.0, T=300.0, Z=1.0, MW=28.97, k=1.4,
        P1=r_crit["P1_bara"] * 1e5, P2=r_crit["P2_bara"] * 1e5,
        Kd=0.975, Kb=1.0, Kc=1.0,
    ) * 1e6
    assert_close("API 520 Critical Gas (k=1.4, 10 bara)", r_crit["reqAreaMm2"], a_ref_crit_mm2)

    # 2. Subcritical gas/vapor (P2/P1 ~ 0.79)
    r_sub = run_engine({
        "fluidPhase": "gas", "flowRateKgHr": 20000,
        "setPressureBarg": 10.0, "overpressurePct": 10,
        "superimposedBackBarg": 8.5, "builtUpBackBarg": 0.0, "atmPressureBara": 1.01325,
        "relievingTempC": 40.0, "mw": 28.97, "k": 1.4, "z": 0.98,
        "valveType": "pilot", "autoKb": True,
    })
    a_ref_sub_mm2 = API520_A_g(
        m=20000 / 3600.0, T=313.15, Z=0.98, MW=28.97, k=1.4,
        P1=r_sub["P1_bara"] * 1e5, P2=r_sub["P2_bara"] * 1e5,
        Kd=0.975, Kb=1.0, Kc=1.0,
    ) * 1e6
    assert_close("API 520 Subcritical Gas (F2)", r_sub["reqAreaMm2"], a_ref_sub_mm2)

    # 3. High-pressure saturated steam (Napier Kn > 1)
    r_stm = run_engine({
        "fluidPhase": "steam", "flowRateKgHr": 69626.4,
        "setPressureBarg": 110.316, "overpressurePct": 10,
        "superimposedBackBarg": 0, "builtUpBackBarg": 0, "atmPressureBara": 1.01325,
        "steamSuperheatC": 0, "valveType": "conventional", "autoKb": True,
    })
    p1_pa = r_stm["P1_bara"] * 1e5
    a_ref_stm_mm2 = API520_A_steam(
        m=69626.4 / 3600.0, T=604.0, P1=p1_pa, Kd=0.975, Kb=1.0, Kc=1.0,
    ) * 1e6
    assert_close("API 520 HP Saturated Steam (Kn)", r_stm["reqAreaMm2"], a_ref_stm_mm2, tol_pct=1.0)

    print("All fluids cross-checks PASSED.")


if __name__ == "__main__":
    main()
