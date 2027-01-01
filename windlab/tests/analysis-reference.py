"""Optional independent check. Requires Python 3, NumPy, SciPy and Node.js.

The app never imports this file. No MATLAB installation or project data
files are needed. References are calculated from Eqs. 49 and 100 each run.
"""
import json
from pathlib import Path
import subprocess

import numpy as np
from scipy import optimize, signal

HERE = Path(__file__).resolve().parent
CASES = [
    dict(tower=False, kp=906.71, ki=587.15),
    dict(tower=False, kp=105.2, ki=35.309),
    dict(tower=True, kp=148.9421, ki=55.8162),
    dict(tower=True, kp=165.53, ki=7.5068),
    dict(tower=True, kp=906.71, ki=587.15),
    dict(tower=False, kp=906.706242243536, ki=587.146826389188),
    dict(tower=False, kp=105.2006, ki=35.3092),
]
PROGRAM = """
require('../dist/analysis.js');
const cases = JSON.parse(process.argv[1]);
console.log(JSON.stringify(cases.map(globalThis.Analysis.compute)));
"""


def crossing_roots(function, grid):
    vals = function(grid)
    for i in np.flatnonzero(vals[:-1] * vals[1:] < 0):
        yield optimize.brentq(function, grid[i], grid[i + 1], xtol=1e-14)


def response_metrics(num, closed):
    # Partial-fraction solution of T(s)/s. None of the tested loops has
    # repeated poles. Refine both rise crossings, the last band entrance
    # and the peak independently from the JavaScript time grid.
    residues, poles, _ = signal.residue(num, np.polymul(closed, [1, 0]))

    def y(t):
        return np.real(sum(r * np.exp(p * t) for r, p in zip(residues, poles)))

    t = np.arange(0, 120, 0.002)
    v = y(t)
    tail = sum(abs(r) * np.exp(120 * p.real) for r, p in zip(residues, poles) if p != 0)
    assert tail < 0.0001

    def first(level):
        i = np.flatnonzero(v >= level)[0]
        return optimize.brentq(lambda x: y(x) - level, t[i - 1], t[i])

    j = np.flatnonzero(np.abs(v - 1) > 0.02)[-1]
    settling = optimize.brentq(lambda x: abs(y(x) - 1) - 0.02, t[j], t[j + 1])
    i = np.argmax(v)
    peak = optimize.minimize_scalar(
        lambda x: -y(x), bounds=(t[i - 1], t[i + 1]), method="bounded",
        options={"xatol": 1e-11}
    )
    return first(0.90) - first(0.10), settling, 100 * (-peak.fun - 1)


def check(case, result):
    if case["tower"]:
        plant = [0.04535, -0.00211, 0.1879], [1, 10.23, 6.457, 41.79, 1.954]
    else:
        plant = [0.04535], [1, 10.05, 0.4715]
    num = np.polymul(plant[0], [case["kp"], case["ki"]])
    den = np.polymul(plant[1], [1, 0])
    closed = np.polyadd(num, den)
    poles = np.roots(closed)
    stable = np.max(poles.real) < 0
    assert stable == result["stable"]

    def loop(w):
        return np.polyval(num, 1j * w) / np.polyval(den, 1j * w)

    # Direct complex evaluation at every single Bode sample.
    grid = np.geomspace(1e-5, 1e4, 20001)
    w, db, phase = (np.array([s[k] for s in result["bode"]]) for k in ("w", "db", "phase"))
    np.testing.assert_allclose(db, 20 * np.log10(abs(loop(w))), rtol=0, atol=1e-9)
    np.testing.assert_allclose(phase, np.rad2deg(np.unwrap(np.angle(loop(w)))), rtol=0, atol=1e-9)

    wc = list(crossing_roots(lambda x: abs(loop(x)) - 1, grid))
    w180 = [x for x in crossing_roots(lambda z: loop(z).imag, grid) if loop(x).real < 0]
    pm = [(x, np.angle(-loop(x), deg=True)) for x in wc]
    gm = [(x, -20 * np.log10(abs(loop(x)))) for x in w180]
    for key, expected, field in (("phaseMargins", pm, "pm"), ("gainMargins", gm, "gm")):
        actual = [(s["w"], s[field]) for s in result[key]]
        np.testing.assert_allclose(actual, expected, rtol=0, atol=1e-8)

    # Verify the full sampled linear trajectory, including the unstable case.
    t = np.arange(4001) / 100
    _, response = signal.step((num, closed), T=t)
    simulated = np.array([s["value"] for s in result["step"]])
    max_err = np.max(abs(response - simulated))
    assert max_err < 1e-9
    print(f"{case}   max |step error| = {max_err:.3g}")
    if stable:
        ref = np.array(response_metrics(num, closed))
        obs = np.array([result[k] for k in ("rise", "settling", "overshoot")])
        delta = np.abs(obs - ref)
        print(f"  |Δ rise, settling, overshoot| = {delta}")
        assert np.all(delta < [1e-4, 3e-5, 3e-5])
    else:
        print(f"  rightmost pole pair = {poles[poles.real > 0]}")
        assert len(wc) == 3 and result["settling"] is None


def sweep():
    # Deterministic gain sweep including pure P, pure I and low-gain cases.
    rng = np.random.default_rng(42)
    trials = []
    for tower in [False, True]:
        pairs = np.r_[rng.uniform([0, 0], [1200, 800], (75, 2)),
                      np.c_[rng.uniform(1, 1200, 10), np.zeros(10)],
                      np.c_[np.zeros(10), rng.uniform(1, 800, 10)],
                      10 ** rng.uniform([-2, -2], [2, 2], (8, 2))]
        trials.extend(dict(tower=tower, kp=float(kp), ki=float(ki)) for kp, ki in pairs)
    project = """
    require('../dist/analysis.js');
    const cases = JSON.parse(process.argv[1]);
    console.log(JSON.stringify(cases.map(c => {
      const { stable, phaseMargins, gainMargins } = Analysis.compute(c);
      return { stable, phaseMargins, gainMargins };
    })));
    """
    records = json.loads(subprocess.check_output(
        ["node", "-e", project, json.dumps(trials)], cwd=HERE
    ))
    grid = np.geomspace(1e-6, 1e4, 20001)
    assert len(records) == len(trials)
    for t, record in zip(trials, records):
        kp, ki = t["kp"], t["ki"]
        n = np.polymul([kp, ki] if ki else [kp],
                       [0.04535, -0.00211, 0.1879] if t["tower"] else [0.04535])
        d = np.polymul([1, 0] if ki else [1],
                       [1, 10.23, 6.457, 41.79, 1.954] if t["tower"] else [1, 10.05, 0.4715])
        assert record["stable"] == (np.max(np.roots(np.polyadd(n, d)).real) < 0)

        def loop(w):
            return np.polyval(n, 1j*w) / np.polyval(d, 1j*w)

        v = loop(grid)
        a, b = abs(v) - 1, v.imag
        phase_count = np.count_nonzero(a[:-1] * a[1:] < 0)
        gain_count = np.count_nonzero((b[:-1] * b[1:] < 0) & (v[:-1].real < 0))
        assert phase_count == len(record["phaseMargins"])
        assert gain_count == len(record["gainMargins"])
        for m in record["phaseMargins"]:
            assert abs(abs(loop(m["w"])) - 1) < 1e-8
        for m in record["gainMargins"]:
            assert abs(np.angle(-loop(m["w"]))) < 1e-8
    print(f"Checked stability and crossover counts for {len(trials)} additional gain pairs.")


if __name__ == "__main__":
    data = subprocess.check_output(["node", "-e", PROGRAM, json.dumps(CASES)], cwd=HERE)
    results = json.loads(data)
    assert len(results) == len(CASES)
    for params, js in zip(CASES, results):
        check(params, js)
    sweep()
    print("All independent linear checks passed.")
