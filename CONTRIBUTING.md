# Contributing to the pitch control experiment

Reproducible numerical comparisons, tests and clearer explanations are welcome. Use [the issue tracker](https://github.com/eduardlych/wind-turbine-control/issues) for questions or a result you cannot reproduce.

## Run the checks

Python 3.9 or later is sufficient. From the project root, run `make check` or the two commands below.

```sh
python3 -m unittest -v verify check_slx test_steps test_benchmark
python3 sweep_report.py --check
```

The checks cover the controller design, two nonlinear experiments, pitch limits, anti-windup, trace export, the portable build and the structure of the original models. GitHub Actions also runs the six thesis simulations in MATLAB and Simulink R2025b.

## Investigate a difference

One open question is why total pitch travel on the [step input](EXPERIMENTS.md#where-the-simulations-differ) differs between Python and Simulink. A useful comparison would separate the travel during each transition from the travel on each steady plateau. Include the input, time grid and solver settings so someone else can repeat the calculation.

## Send a change

1. Keep the change focused. Include the command, expected result and a test for a numerical fix.
2. Compare both tunings on identical wind samples and state the time window and units. Keep the archived reference data intact. Explain any proposed tolerance change with evidence.
3. For Python changes, keep the standard-library runtime and the MIT marker. The [licence](LICENSE) covers marked Python files and the Makefile. Only contribute material you have the right to share.
4. Run the checks and open a pull request describing what you observed. Please omit private files, local paths and student records.
