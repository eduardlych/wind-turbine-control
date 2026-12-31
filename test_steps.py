# SPDX-License-Identifier: MIT
# SPDX-FileCopyrightText: 2026 Eduard Lych
"""Regression tests for the staircase experiment and pitch actuator."""

import csv
import math
import unittest

from replay import (GAINS, HERE, PITCH_0, SPEED_REF, WIND_0, WIND_DT,
                    derivatives, simulate)
from steps import step_metrics, step_wind


class StepChecks(unittest.TestCase):
    def test_wind_grid(self):
        wind = step_wind()
        self.assertEqual(WIND_DT, 0.05)
        self.assertEqual(len(wind), 22401)
        self.assertAlmostEqual(wind[-1], 17.24)
        for k, level in enumerate((17.24, 17.74, 18.24, 18.74, 18.24, 17.74, 17.24)):
            with self.subTest(plateau=k):
                block = wind[3200*k:3200*(k + 1)]
                self.assertAlmostEqual(min(block), level)
                self.assertAlmostEqual(max(block), level)

    def test_window_and_pitch_gradient(self):
        # The pre-window sample affects only the first central difference.
        states = [(SPEED_REF, 0, 0, 0, 0)] * 22401
        states[3199] = (SPEED_REF + 1, 0.2, 0, 4, 0)
        states[3200] = (SPEED_REF + 0.1, 0, 0, 0.2, 0)
        states[-1] = (SPEED_REF - 0.2, 0.3, 0, -0.5, 0)
        rms, travel, peak, tower = step_metrics(states)
        self.assertAlmostEqual(rms, math.sqrt((0.1**2 + 0.2**2) / 19201))
        # Nonzero absolute rates at t=160, 1119.95, 1120 s are 2, 3 and 6.
        self.assertAlmostEqual(travel, 0.05 * (2/2 + 3 + 6/2))
        self.assertAlmostEqual(peak, 6)
        self.assertAlmostEqual(tower, 0.5)
        with self.assertRaises(ValueError):
            step_metrics(states[:-1])

    def test_saturation_and_integral_recovery(self):
        # Both published profiles stay below 8 deg/s. Force both signs here.
        for command, expected_rate, correction in [(100, 8, -10), (-10, -8, 10)]:
            with self.subTest(command=command):
                state = (SPEED_REF, PITCH_0, command - PITCH_0, 0, 0)
                _, pitch_rate, integral_rate, _, _ = derivatives(state, WIND_0, GAINS["LCD1"])
                self.assertAlmostEqual(pitch_rate, expected_rate)
                self.assertAlmostEqual(integral_rate, correction)

    def test_step_replay(self):
        with (HERE / "results/steps.csv").open(newline="", encoding="ascii") as f:
            rows = {r["Regulator"]: r for r in csv.DictReader(f)}
        # The original thesis names the Search tuning "ChatGPT".
        # Total travel differs from Simulink by 15–17%. Keep a separate
        # fixed-step regression target instead of loosening the reference test.
        targets = {"LCD1": ("LCD1", 13.24495), "Search": ("ChatGPT", 11.38149)}
        wind = step_wind()
        for name, (label, python_travel) in targets.items():
            with self.subTest(design=name):
                row = rows[label]
                states = list(simulate(wind, GAINS[name]))
                rms, travel, rate, tower = step_metrics(states)
                for actual, column, tol in (
                    (rms, "RMSOmegaError_radps", 0.01),
                    (rate, "MaxAbsBetaDot_degps", 0.02),
                    (tower, "MaxAbsTowerY_m", 0.01),
                ):
                    target = float(row[column])
                    self.assertAlmostEqual(actual, target, delta=tol * target, msg=column)
                self.assertAlmostEqual(travel, python_travel, delta=0.001)


if __name__ == "__main__":
    unittest.main(verbosity=2)
