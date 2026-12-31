# Pitch control for a 5 MW wind turbine

[![Automated checks](https://github.com/eduardlych/wind-turbine-control/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/eduardlych/wind-turbine-control/actions/workflows/ci.yml) · [Run locally](#run-the-comparison) · [Simulink models](models/) · [Thesis plots and data](results/) · [Portfolio](https://github.com/eduardlych)

**Can a turbine hold its speed more closely without making the blades work harder?** Compare two PI controllers on the same simulated wind, then try your own gains. In all [40 follow-up comparisons](#follow-up-study-with-40-new-wind-inputs), the controller with lower rotor speed error also demanded more blade movement.

I’m [Eduard Lych](https://github.com/eduardlych), an electrical engineering MSc student at the Technical University of Denmark. I built the original Simulink models for my individual BSc thesis. I now maintain a Python implementation so students can run the experiment without MATLAB or special hardware.

## Try your own controller

Use Python 3.9 or later. All imports are from the standard library or this repository. On Windows, use `py -3` in place of `python3`.

```sh
git clone https://github.com/eduardlych/wind-turbine-control.git
cd wind-turbine-control
python3 benchmark.py steps --gains 148.9421 25
```

This keeps the proportional gain of LCD1 and reduces its integral gain from 55.8162 to 25. The seven wind plateaus are generated in memory.

| Python simulation | RMS rotor speed error (rad/s) | Pitch travel (°) | Peak tower displacement (mm) |
| --- | ---: | ---: | ---: |
| LCD1 | 0.0008247 | 13.245 | 52.28 |
| Search | 0.0020818 | 11.381 | 44.67 |
| Your trial | 0.0012105 | 11.669 | 47.28 |

The trial gives up some speed accuracy to reduce blade travel. Try `python3 benchmark.py wind1 --gains 148.9421 25` to see whether that trade-off holds through gusts. The [lab guide](EXPERIMENTS.md) covers units, CSV traces, JSON and a portable version for offline use.

**Scope.** The [MIT licence](LICENSE) covers the marked Python files and Makefile. The [thesis archive](results/) is separate. On the step input, Python predicts 15–17% less total pitch travel than Simulink. [See the comparison](EXPERIMENTS.md#where-the-simulations-differ) before using absolute values.

![Profile 1 in the Python replay, showing the wind drop, speed error and blade movement](figures/response.svg)

*Near 546 s, the faster recovery of the teal curve coincides with a larger pitch adjustment. The plot shows a short interval of the Python replay. The table below uses the full evaluation windows in Simulink.*

## Control loop

Above rated wind speed, the controller increases pitch when the rotor turns too fast. This reduces aerodynamic torque. Tower motion also changes the wind speed seen by the rotor.

```mermaid
flowchart TD
    W["Wind input"] --> A["Aerodynamics"]
    A -->|Torque| R["Rotor and generator load"]
    R -->|Rotor speed minus rated speed| C["PI with anti-windup"]
    C --> P["Pitch actuator"]
    P -->|Blade angle| A
    A -->|Thrust| T["Tower motion"]
    T -->|Subtract tower velocity from wind| A
```

I linearised the plant at **17.24 m/s, 12.1 rpm and 19.38° pitch**. Both loops cross unity gain below the first tower mode of 2.04 rad/s. The actuator has a 0.10 s time constant, a 0–90° range and an 8°/s rate limit. The controller takes speed error in rad/s and commands pitch in degrees. See the [Simulink diagram](figures/closed-loop.png), [plant parameters](matlab/plant_parameters.m) and [equations in Python](replay.py).

| Fixed PI tuning | Kp | Ki | Integral time | Crossover | Phase margin |
| --- | ---: | ---: | ---: | ---: | ---: |
| [LCD1, frequency design](matlab/design/LCD1_PI.m) | 148.9421 | 55.8162 | 2.67 s | 0.7495 rad/s | 60.0° |
| [Search, candidate ranking](matlab/design/GPT_PI.m) | 165.53 | 7.5068 | 22.05 s | 0.7464 rad/s | 83.1° |

I used ChatGPT to help develop the candidate search, labelled **ChatGPT PI** in the original figures. It scores reference tracking, control effort and stability margins. Its optional wind disturbance term was disabled (`Gv = []`). Wind rejection was therefore outside the search objective. These results compare two fixed tunings.

## Results from the thesis

The error and travel columns list **LCD1 / Search**. Percentages use Search as the baseline. I calculated RMS speed error and integrated the absolute pitch rate over the same window for each pair.

| Simulink input and evaluation window | RMS error (rad/s) | Error reduction | Pitch travel (°) | Extra travel |
| --- | ---: | ---: | ---: | ---: |
| [Steps](results/steps.csv), 160–1120 s | 0.0008221 / 0.0020814 | 60.5% | 15.87 / 13.41 | 18.3% |
| [Profile 1](data/reference.csv), 100–700 s | 0.0087305 / 0.019433 | 55.1% | 319.25 / 256.69 | 24.4% |
| [Profile 2](results/wind2.csv), 100–900 s | 0.0048542 / 0.015758 | 69.2% | 182.99 / 145.45 | 25.8% |

On profile 1, peak absolute tower displacement rose from **97.46 to 125.64 mm**. The increase was about 3 mm on profile 2. [Inspect the tower response and the separate high- and low-wind results](results/).

## Run the comparison

Run commands from the repository root. Choose the path that matches the question you want to check.

### Can I reproduce the trend without MATLAB?

Python 3.9 or later, standard library only.

```sh
python3 replay.py
python3 -m unittest -v verify check_slx test_steps test_benchmark
python3 sweep_report.py --check
```

The [replay](replay.py) integrates the reduced model on [profile 1](data/wind.csv) using fourth-order Runge–Kutta with a 25 ms step. Expect RMS errors near **0.0087440 / 0.0194391 rad/s** and pitch travel near **320.12 / 257.67°**. RMS error and travel agree with the archived Simulink values to within 0.4%. Peak rate differs by up to about 5.3%.

With Make installed, `make check` runs the last two commands. They test both wind inputs, the actuator limits, CSV and JSON output and the portable build. They also compare both SLX plant definitions and verify the follow-up plot against its CSV. These commands do not launch Simulink. Use `make plot` to regenerate the two SVG charts.

### Can I rerun the six thesis simulations?

Use MATLAB R2025b with Simulink, as in the [automated check](.github/workflows/ci.yml). [View the six recorded simulations](https://github.com/eduardlych/wind-turbine-control/actions/runs/51703546333/job/159830426122). The [runner](run_thesis.m) supplies model variables and aligns the logged signals.

```matlab
[metrics, trace] = run_thesis("wind1");
disp(metrics)
check_thesis
```

Use `"wind2"` or `"steps"` to inspect another input. [check_thesis.m](check_thesis.m) runs both tunings on all three inputs, checks the actuator bounds and compares metrics against archived values with explicit tolerances.

Base MATLAB can reproduce the LCD1 gains with `[Kp, Ki, wc, margin] = pitch_design()`. The [original tuning scripts](matlab/design/) additionally require Control System Toolbox. The optional grid search evaluates 48,400 gain pairs and writes plots to a local `files/` directory.

## Follow-up study with 40 new wind inputs

I held both gain pairs fixed and changed only the turbulence. Each controller saw the same wind within each pair. The thesis used seed 7. The follow-up used seeds 101–120 and 201–220.

| Wind family | Pairs | Median RMS error reduction | Median extra pitch travel |
| --- | ---: | ---: | ---: |
| Profile 1 | 20 | 51.8% | 23.9% |
| Profile 2 | 20 | 70.4% | 30.2% |

LCD1 reduced error and increased travel in **40 of 40 pairs**. Peak absolute tower displacement increased in **39 of 40**. The exception was profile 1, seed 106. I calculated the percentage changes within each pair before taking the median.

![Each point shows the change in pitch travel and speed error for a paired wind input](figures/wind-sweep.svg)

[Paired CSV](results/wind-sweep.csv) · [Chart calculation](sweep_report.py) · [Recorded Simulink run](https://github.com/eduardlych/wind-turbine-control/actions/runs/51702585810)

To regenerate all 80 simulations in MATLAB with Simulink, run [wind_sweep.m](wind_sweep.m) and save a separate file for comparison.

```matlab
trials = wind_sweep();
writetable(trials, 'sweep-local.csv')
```

## Scope and sources

These simulations use synthetic wind, an empirical power coefficient, a local thrust approximation and one tower mode. The results describe speed regulation and actuator motion in this model. Field performance, fatigue life and energy yield remain untested.

The two models, tuning scripts and selected figures come from my individual BSc thesis, *Modellering og regulering af en vindmølle*, submitted 26 June 2026. I adapted the parameter setup and wind generators from the project scripts.

- J. Jonkman et al., [Definition of a 5-MW Reference Wind Turbine for Offshore System Development](https://doi.org/10.2172/947422), NREL/TP-500-38060, 2009. Reference turbine.
- L. C. Henriksen, [Model Predictive Control of a Wind Turbine](https://www2.imm.dtu.dk/pubdb/edoc/imm5256.pdf), DTU, IMM-M.Sc.-2007-41, 2007. The turbulence filter approximates curves in Figure 2.2.

## Maintenance and reuse

[Report a reproducible result](https://github.com/eduardlych/wind-turbine-control/issues/new/choose) or [contribute a test](CONTRIBUTING.md). I am particularly interested in comparisons of pitch travel across solvers and sampling grids.

The [MIT licence](LICENSE) applies only to Python source files, including tests, and the Makefile marked `SPDX-License-Identifier: MIT`. MATLAB code, Simulink models, data, figures and thesis materials are outside that grant. The [portable step experiment](EXPERIMENTS.md#portable-step-experiment) contains just the marked runtime code and its licence.
