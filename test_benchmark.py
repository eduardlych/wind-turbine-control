# SPDX-License-Identifier: MIT
# SPDX-FileCopyrightText: 2026 Eduard Lych
"""Public CLI, paired input, trace export and stand-alone build checks."""
import csv
import io
import json
import subprocess
import sys
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path
from zipfile import ZipFile

import benchmark
import bundle
from replay import GAINS, WIND_0, Sample, score, simulate


class BenchmarkChecks(unittest.TestCase):
    def test_gain_pair_uses_identical_input_and_grid(self):
        before = GAINS.copy()
        summary, traces = benchmark.compare("wind1", GAINS["LCD1"])
        self.assertEqual(GAINS, before)
        self.assertEqual(len(summary["results"]), 3)
        self.assertEqual(len(traces["Custom"]), 12000)
        self.assertEqual(traces["LCD1"], traces["Custom"])
        self.assertEqual(traces["Custom"][-1].time_s, 700.0)
        self.assertAlmostEqual(summary["results"][2]["pitch_travel_deg"], 320.1179, places=3)

    def test_reject_invalid_inputs(self):
        for args in (["--gains", "nan", "35"], ["--gains", "1", "inf"],
                     ["--gains", "0", "-1"], ["--subdivisions", "0"], ["other"]):
            with self.subTest(args=args), redirect_stderr(io.StringIO()):
                with self.assertRaises(SystemExit) as exc:
                    benchmark.main(args)
                self.assertEqual(exc.exception.code, 2)
        for n in (0, -1, 1.5):
            with self.assertRaises(ValueError):
                list(simulate([WIND_0, WIND_0], GAINS["LCD1"], n))
        with self.assertRaises(ValueError):
            list(simulate([], GAINS["LCD1"]))

    def test_invalid_wind_is_rejected_before_it_can_be_clipped(self):
        for bad in (float("nan"), float("inf"), float("-inf")):
            with self.assertRaisesRegex(ValueError, "Wind samples must be finite"):
                list(simulate([WIND_0, bad, WIND_0], GAINS["LCD1"]))
            with self.assertRaisesRegex(ValueError, "finite pair"):
                list(simulate([WIND_0]*2, (bad, 1)))

    def test_trace_reproduces_json_metrics(self):
        with tempfile.TemporaryDirectory() as folder:
            out = Path(folder) / "trace.csv"
            capture = io.StringIO()
            with redirect_stdout(capture):
                benchmark.main(["steps", "--csv", str(out), "--json"])
            summary = json.loads(capture.getvalue())
            self.assertEqual(summary["samples_per_design"], 22401)
            self.assertEqual(summary["evaluation_start_s"], 160)
            traces = {name: [] for name in GAINS}
            with out.open(newline="", encoding="utf-8") as file:
                rows = csv.reader(file)
                self.assertEqual(next(rows), ["design", *Sample._fields])
                for name, *row in rows:
                    traces[name].append(Sample(*map(float, row)))
            for result in summary["results"]:
                trace = traces[result["design"]]
                self.assertEqual(len(trace), 22401)
                actual = score(trace, summary["evaluation_start_s"])
                self.assertEqual(actual, tuple(result[k] for k in benchmark.METRICS))
            original = out.read_bytes()
            with self.assertRaises(FileExistsError):
                benchmark.export_csv(out, {})
            self.assertEqual(out.read_bytes(), original)

    def test_portable_experiment(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "pitch.pyz"
            bundle.build(path)
            with ZipFile(path) as f:
                self.assertEqual(set(f.namelist()), {"LICENSE", "__main__.py", "replay.py", "steps.py"})
            other = path.with_name("copy.pyz")
            bundle.build(other)
            self.assertEqual(path.read_bytes(), other.read_bytes())
            cmd = [sys.executable, "-I", str(path)]
            run = subprocess.run(cmd + ["--json"], cwd=folder, capture_output=True,
                                 text=True, check=True)
            data = json.loads(run.stdout)
            self.assertEqual(data["scenario"], "steps")
            self.assertAlmostEqual(data["results"][0]["pitch_travel_deg"], 13.245, places=3)
            missing = subprocess.run(cmd + ["wind1"], cwd=folder, capture_output=True, text=True)
            self.assertEqual(missing.returncode, 2)
            self.assertIn("full repository", missing.stderr)


if __name__ == "__main__":
    unittest.main(verbosity=2)
