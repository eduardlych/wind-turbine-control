# SPDX-License-Identifier: MIT
# SPDX-FileCopyrightText: 2026 Eduard Lych
"""Compare pitch controllers on identical wind inputs using only Python."""
import argparse
import csv
import json
from math import isfinite
from pathlib import Path

from replay import GAINS, HERE, WIND_DT, Sample, samples, score, simulate, wind_series
from steps import PLATEAU_S, step_wind

METRICS = ("rms_error_rad_s", "pitch_travel_deg", "peak_rate_deg_s", "peak_tower_m")


def gain(value):
    x = float(value)
    if not isfinite(x) or x < 0:
        raise argparse.ArgumentTypeError("Use finite, non-negative gains")
    return x


def compare(scenario, gains=None, subdivisions=2):
    """Return one summary and the full analysis traces for a paired experiment."""
    if subdivisions not in (1, 2, 4, 8):
        raise ValueError("Choose 1, 2, 4 or 8 subdivisions")
    if scenario == "steps":
        wind, count, start = step_wind(), None, PLATEAU_S
    elif scenario == "wind1":
        wind, count, start = wind_series(), 12000, 100
    else:
        raise ValueError("Choose steps or wind1")
    designs = dict(GAINS)
    if gains is not None:
        if len(gains) != 2 or not all(isfinite(x) and x >= 0 for x in gains):
            raise ValueError("Provide two finite, non-negative PI gains")
        designs["Custom"] = tuple(gains)

    results, traces = [], {}
    for name, pair in designs.items():
        states = list(simulate(wind, pair, subdivisions))
        trace = list(samples(states, count))
        values = score(trace, start)
        if not all(map(isfinite, values)):
            raise ValueError(f"{name} produced non-finite metrics")
        traces[name] = trace
        results.append(dict(design=name, kp=pair[0], ki=pair[1], **dict(zip(METRICS, values))))
    return {
        "scenario": scenario,
        "integration_step_s": WIND_DT / subdivisions,
        "evaluation_start_s": start,
        "end_s": (len(wind) - 1) * WIND_DT,
        "samples_per_design": count or len(wind),
        "results": results,
    }, traces


def export_csv(path, traces):
    """Write all output samples, including warm-up. Never replace existing files."""
    with path.open("x", encoding="utf-8", newline="") as output:
        writer = csv.writer(output)
        writer.writerow(("design", *Sample._fields))
        for name, trace in traces.items():
            writer.writerows((name, *row) for row in trace)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("scenario", choices=("steps", "wind1"), nargs="?", default="steps",
                        help="steps generates its own wind. wind1 uses data/wind.csv in the checkout")
    parser.add_argument("--gains", nargs=2, type=gain, metavar=("KP", "KI"),
                        help="Add a third PI controller to the comparison")
    parser.add_argument("--subdivisions", type=int, choices=(1, 2, 4, 8), default=2,
                        help="RK4 substeps per 50 ms wind sample (default 2)")
    parser.add_argument("--csv", type=Path, help="Write traces to a new CSV file")
    parser.add_argument("--json", action="store_true", help="Print summary as JSON")
    args = parser.parse_args(argv)
    try:
        summary, traces = compare(args.scenario, args.gains, args.subdivisions)
        if args.csv:
            export_csv(args.csv, traces)
    except FileExistsError:
        parser.error(f"{args.csv} already exists. Choose a new CSV path")
    except (FileNotFoundError, NotADirectoryError) as exc:
        if exc.filename == str(HERE / "data/wind.csv"):
            parser.error("wind1 needs the full repository with data/wind.csv")
        parser.error(str(exc))
    except (ValueError, ArithmeticError, OSError) as exc:
        parser.error(str(exc))

    if args.json:
        print(json.dumps(summary, indent=2, allow_nan=False))
        return
    print(f"{args.scenario}   {summary['evaluation_start_s']} to {summary['end_s']:g} s"
          f"   RK4 step {1000 * summary['integration_step_s']:g} ms")
    print("Design     RMS (rad/s)    Travel (deg)    Peak rate (deg/s)    Peak tower (m)")
    for r in summary["results"]:
        print(f"{r['design']:<8} {r['rms_error_rad_s']:>13.7f} {r['pitch_travel_deg']:>15.3f}"
              f" {r['peak_rate_deg_s']:>20.4f} {r['peak_tower_m']:>17.6f}")
    if args.scenario == "steps":
        print("For the two reference tunings, simulated travel here is 15-17% below the Simulink archive.")


if __name__ == "__main__":
    main()
