# Linear loop verification

Eduard Lych, *Modellering og regulering af en vindmølle*, DTU, 26 June 2026. Operating point at 17.24 m/s, 19.38° pitch, 12.1 rpm. The reported linear step is the response to a normalized change in the rotor-speed reference. Wind disturbances and actuator rate limits are evaluated separately by the nonlinear model.

## Transfer functions

The implementation follows Eqs. (49) and (100) and the project scripts `03_Project/HERE/Compare.m` and `03_Project/Results/NEXT Model/Regulator/Bode_step.m`. The inputs are pitch reference in degrees, the outputs are rotor speed in rad/s, and both plants include the 0.1 s actuator.

```text
G_rigid(s) = −0.04535 / (s² + 10.05 s + 0.4715)
G_tower(s) = (−0.04535 s² + 0.00211 s − 0.1879) /
             (s⁴ + 10.23 s³ + 6.457 s² + 41.79 s + 1.954)
C(s)       = Kp + Ki/s
L(s)       = −C(s) G(s)
T(s)       = L(s) / (1 + L(s))
```

With this sign convention an increase in rotor speed commands higher pitch. The actuator enters the loop once. These fixed linearizations remain at the thesis operating point while the nonlinear simulation evolves.

## Reproduction with printed gains

Each paired cell shows the published result followed by the JavaScript result. The first two rows refer to Table 2 and the last two to Table 6. Times are in seconds and overshoot is in percent of the asymptotic change.

| Plant and controller | Kp / Ki | Crossover, rad/s | Phase margin, ° | 10–90% rise | 2% settling | Overshoot, % |
|---|---|---|---|---|---|---|
| Rigid LCD1 | 906.71 / 587.15 | 3.885 → 3.88454 | 60.0 → 60.00759 | 0.315 → 0.31485 | 3.216 → 3.21650 | 14.932 → 14.92828 |
| Rigid ChatGPT | 105.20 / 35.309 | 0.55476 → 0.55462 | 60.508 → 60.50353 | 2.2769 → 2.27525 | 11.925 → 11.92626 | 20.583 → 20.58823 |
| Tower LCD1 | 148.9421 / 55.8162 | 0.7495 → 0.74950 | 60.001 → 60.00000 | 1.716 → 1.71504 | 9.852 → 9.85314 | 19.663 → 19.68531 |
| Tower ChatGPT | 165.53 / 7.5068 | 0.7464 → 0.74642 | 83.135 → 83.13533 | 2.3409 → 2.34039 | 7.9855 → 7.98616 | 1.8270 → 1.82863 |

The two rigid presets in the simulator retain extra digits from the Simulink blocks. They produce 60.00764° and 60.50360°, 3.21651 and 11.92623 s settling, and 14.92825% and 20.58818% overshoot. Both representations of the gains pass the numerical checks.

The original comparison figure `03_Project/Results/NEXT Model/Regulator/bode_samme_tower.png` reports gain margins of 13.2 dB at 1.97 rad/s for LCD1 and 13.5 dB at 1.98 rad/s for ChatGPT. The simulator obtains 13.16588 dB at 1.96561 rad/s and 13.46221 dB at 1.97865 rad/s. Both agree to the precision of the labels. The phase traces use an equivalent continuous branch 360° below that figure. Both rigid presets have infinite gain margin because there is no finite negative-real-axis crossing.

The rigid design scripts `PI_LCD1_NEW.m` and `PI_select_GPT.m` factor the plant into poles at −10 and −0.04715, giving 10.04715 as the coefficient of s. Eq. (49) and `Compare.m` instead specify 10.05. Using the factored coefficient and the original SLX gains gives 60.00000° and 60.50798°. The app consistently uses the printed equation. Variation in numerical time sampling also affects reported peak and crossing metrics. Exact MATLAB solver and automatic step sampling settings for each published number have not been independently reproduced.

## Methods and limits

- All positive real roots in ω² of the gain and phase crossing equations are isolated between stationary points. Negative-real crossings are retained for gain margin. When several crossings exist the summary uses the margin closest to zero in degrees or dB. The returned arrays preserve all crossings, including those outside the plotted 0.01–100 rad/s window.
- Strict Routh–Hurwitz stability is tested on the characteristic polynomial. The original rigid LCD1 gains applied directly to the tower plant give three unity-gain crossings, a critical phase margin of −31.7875°, a gain margin of −3.6211 dB and a right-half-plane pole pair at 0.021145 ± 1.976293j. This reproduces the failure described in Chapter 7.
- The step is propagated by a matrix exponential at 0.01 s intervals for 40 s, following `Bode_step.m`. Crossings use linear interpolation and local peaks use quadratic interpolation. Stable slow cases are followed internally for up to 600 s. A continuous Lyapunov bound on subsequent tracking error checks whether later responses could still leave the settling band or exceed the peak estimate. A missing or unresolved metric is left undefined. Unstable responses have no final-value metrics.
- Pure proportional control uses the actual closed-loop DC gain. With both gains zero the loop has no nonzero frequency response or normalized step metrics.

## Reproducible checks

Run these commands from the source directory. The first requires Node.js. The second additionally requires Python, NumPy and SciPy. These tools are only used during verification.

```sh
node tests/analysis-test.js
python3 tests/analysis-reference.py
```

The independent SciPy check evaluates the complex loop on every plotted frequency, brackets crossings on a separate logarithmic grid, computes characteristic roots, checks every linear step sample and refines metrics using partial fractions. It covers four published gain pairs, the two full-precision rigid presets and the unstable cross-application described above. The largest observed absolute step sample difference across those seven runs was below 9 × 10⁻¹³. Maximum differences from refined continuous metrics were below 0.00009 s for rise, 0.000023 s for settling and 0.000028 percentage points for overshoot. These checks are independent numerical calculations without an execution of MATLAB or Simulink.

A deterministic sweep checks 206 additional gain pairs across the slider ranges, including pure P and pure I. The independent calculation verifies stability from polynomial roots, counts the crossings on a separate logarithmic grid and checks residuals at the frequencies returned by JavaScript.
