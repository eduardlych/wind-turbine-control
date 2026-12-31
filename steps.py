# SPDX-License-Identifier: MIT
# SPDX-FileCopyrightText: 2026 Eduard Lych
"""Reproduce the seven wind plateaus from Table 7 on the original output grid."""

from replay import WIND_0, WIND_DT, samples, score

# run_thesis.m uses a sample at each boundary, including the final time.
PLATEAU_S = 160
LEVELS = tuple(WIND_0 + delta for delta in (0, 0.5, 1, 1.5, 1, 0.5, 0))
TICKS = round(PLATEAU_S / WIND_DT)
SAMPLE_COUNT = len(LEVELS) * TICKS + 1


def step_wind():
    """Wind in m/s at 50 ms intervals. simulate() interpolates between samples."""
    return [v for v in LEVELS for _ in range(TICKS)] + [LEVELS[-1]]


def step_metrics(states):
    """Return RMS speed error, pitch travel, peak pitch rate and peak tower motion.

    Use the 50 ms output samples from 160 through 1120 s, inclusive. As in
    MATLAB's gradient, differentiate before discarding the initial plateau.
    """
    if len(states) != SAMPLE_COUNT:
        raise ValueError(f"Expected {SAMPLE_COUNT} states for the step experiment")

    return score(samples(states), PLATEAU_S)
