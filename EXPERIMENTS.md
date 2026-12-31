# A short pitch control lab

A controller that closely tracks rotor speed can demand extra blade movement. Use one wind input for all three controllers, change just one gain and measure both outcomes. This is a reduced simulation of operation above rated wind speed.

## Change one variable

Start in the repository root with Python 3.9 or later. On Windows, `py -3` works in place of `python3`.

```sh
python3 benchmark.py steps --gains 148.9421 25
python3 benchmark.py wind1 --gains 148.9421 25
```

Each command runs LCD1, Search and your trial on identical samples. The two numbers are proportional and integral gains, in degrees per (rad/s) and degrees per radian. Speed error is measured speed minus the rated reference. The controller adds pitch when speed is high. The actuator limits travel to 0–90° and rate to ±8°/s.

Compare the trial to LCD1. They have the same proportional gain. On the step input, reducing the integral gain from 55.8162 to 25 raises RMS error from 0.0008247 to 0.0012105 rad/s and reduces pitch travel from 13.245° to 11.669°. On profile 1 the same change raises RMS error from 0.0087440 to 0.0136136 rad/s and reduces travel from 320.118° to 279.160°.

**Next experiment.** With the same proportional gain, find a value of Ki that keeps RMS error below 0.012 rad/s on profile 1 while using less travel than LCD1. Check what happens to tower motion. The example gains are for this simulated plant only.

## Export and analyse

```sh
python3 benchmark.py steps --gains 148.9421 40 --csv trace.csv --json
```

The program prints the gains, integration step, evaluation window and four metrics as JSON. It creates a new CSV with the full output, including the initial settling period. Choose a new filename if the file already exists.

| CSV field | Meaning |
| --- | --- |
| `design` | LCD1, Search or Custom |
| `time_s` | Time from the beginning of the simulation |
| `error_rad_s` | Rotor speed minus the reference in rad/s |
| `pitch_deg` | Actual blade pitch in degrees |
| `rate_deg_s` | Signed pitch rate estimated on the output grid |
| `tower_m` | Signed fore–aft displacement of the tower top in metres |

To reproduce the two most important metrics from the exported step trace, try this in Python.

```python
import csv
from math import sqrt

with open("trace.csv", newline="", encoding="utf-8") as file:
    rows = [r for r in csv.DictReader(file)
            if r["design"] == "Custom" and float(r["time_s"]) >= 160]

error = [float(r["error_rad_s"]) for r in rows]
rate = [abs(float(r["rate_deg_s"])) for r in rows]
dt = (float(rows[-1]["time_s"]) - float(rows[0]["time_s"])) / (len(rows) - 1)
print("RMS error (rad/s)", sqrt(sum(x*x for x in error) / len(error)))
print("Travel (deg)", dt * (sum(rate) - (rate[0] + rate[-1]) / 2))
```

For `wind1`, start at 100 s. Always take rates from the full trace. Trimming before differentiation would change the first sample in the window.

## Where the simulations differ

The Python model uses fourth-order Runge–Kutta, two 25 ms steps per 50 ms wind sample and linear interpolation of wind. The archived [Simulink runs](results/) use a variable-step solver. Both analyses differentiate pitch on the output grid, integrate absolute pitch rate with the trapezoidal rule and report absolute peaks.

| Case | Grid and scoring window | Python travel (°) | Simulink travel (°) |
| --- | --- | ---: | ---: |
| Steps, LCD1 | 22,401 outputs, 160–1120 s | 13.245 | 15.868 |
| Steps, Search | 22,401 outputs, 160–1120 s | 11.381 | 13.413 |
| Profile 1, LCD1 | 12,000 outputs, 100–700 s | 320.118 | 319.250 |
| Profile 1, Search | 12,000 outputs, 100–700 s | 257.669 | 256.690 |

On [steps](results/steps.csv), RMS speed error and peak tower displacement agree within 0.5%, but Python gives 15–17% less pitch travel. Run `python3 benchmark.py steps --subdivisions 8 --json` to reduce the integration step to 6.25 ms. Each travel value changes by less than 0.00001°. The cause of the discrepancy remains open. The tests use separate Python travel targets for this input and preserve the original Simulink references.

On [profile 1](data/reference.csv), RMS speed error and pitch travel agree within 0.4%. Peak pitch rate differs by up to 5.3%. The reduced model and its local thrust approximation limit the conclusions. Neither travel nor tower displacement measures fatigue life.

## Portable step experiment

For an offline class or workshop, build a single file with the Python standard library.

```sh
python3 bundle.py pitch.pyz
python3 pitch.pyz steps --gains 148.9421 40
```

Copy `pitch.pyz` to a computer with Python 3.9 or later. The archive contains the [MIT licence](LICENSE), [benchmark.py](benchmark.py) as `__main__.py`, [replay.py](replay.py) and [steps.py](steps.py). No additional downloads are needed. Profile 1 depends on the wind data in the full repository. The archive builder refuses to overwrite an existing file.

[Back to the project](README.md) · [Contributing](CONTRIBUTING.md)
