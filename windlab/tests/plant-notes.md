# Nonlinear plant and verification

The simulator implements Eduard Lych’s reduced Region 3 model from *Modellering og regulering af en vindmølle*, DTU, 26 June 2026. All numerical comparisons below use software models. No turbine measurements or fresh Simulink runs were available for this comparison.

## Reproduce the checks

From the source package root, run `node tests/plant-test.js` for operating point, linearization, actuator, tower and staircase checks. Run `node tests/rigid-history.js` for archived rigid gains and `node tests/replay.js` for the two synthetic wind inputs. The optional `python tests/solver-check.py` uses installed NumPy, SciPy and Node to check the equations independently. It reads only the wind inputs from JavaScript. None of these tests require a network connection.

The tolerances in the automated checks are regression thresholds chosen for this implementation. The tables below give the observed differences so readers can judge their significance. Tests report the pitch travel discrepancy separately.

The optional source audit runs with `python tests/plant-source.py /path/to/original.zip`. Give it the original MATLAB project archive. It reads SLX block parameters and solver settings without executing MATLAB. Add `--figures` with PyMuPDF and Pillow installed to verify the figure provenance described below.

## Model lineage

The primary sources are `03_Project/HERE/param.m` and six models in the same folder of the original project archive. The two open-loop plants are `HERE.slx` and `HERE_dynamik.slx`. The table lists the continuous PI gains from the remaining models, read from the PID blocks inside the SLX archives.

| Simulink model | Plant and design | Kp | Ki |
|---|---|---:|---:|
| HERE_PI.slx | Rigid, LCD1 | 906.706242243536 | 587.146826389188 |
| HERE_PI_GPT.slx | Rigid, ChatGPT-assisted | 105.2006 | 35.3092 |
| HERE_dynamik_PI.slx | Flexible, LCD1 | 148.9421 | 55.8162 |
| HERE_dynamik_GPT.slx | Flexible, ChatGPT-assisted | 165.53 | 7.5068 |

- **Aerodynamics.** Equations 5–6 generate a 181 × 150 table on β = 0, 0.5, …, 90° and λ = 0.1, 0.2, …, 15. Nonpositive inverse corrected tip-speed ratios produce zero. Each node is clipped to [0, 0.5] before bilinear interpolation. Simulink uses clipped lookup boundaries. Its saturation blocks impose floors of 0.1 on speed, effective wind and λ for the ratio calculation. The force factor uses the original effective wind squared.
- **Drivetrain.** The rotor equation is Jω̇ = Tₐ − 97Tg with J = 43,858,391 kg m² and Tg = 43,093.55 N m. Tₐ = ½ρARvₑff² Cₚ/λ, ρ = 1.225 kg/m³, R = 63 m, A = 12,445.3 m². This uses the area literal in the model. Electrical power equals 0.944 × 97 × Tg × ω. Constant torque allows power to exceed 5 MW. The rotor integrator has a zero lower limit. Start-up and restart are outside the model’s intended domain.
- **Pitch.** The error is ω − ωref in rad/s. The PI output is a change in degrees relative to 19.38°. Simulink limits that change to [−19.38, 70.62]° with back-calculation gain 1 s⁻¹. The integrated controller state includes Ki. Its derivative is Ki times error plus the back-calculation gain times the difference between saturated and requested pitch. The actuator follows β̇ = clip((βref − β)/0.10, −8, 8) °/s with 0–90° angle limits. A manual command bypasses the controller and freezes its state.
- **Tower.** Equations 79–97 give vₑff = v − ẏ, Cₜ = clip(0.29 Cₚ/Cₚ₀, 0.02, 1.20), Fₜ = ½ρAvₑff² Cₜ and mÿ = Fₜ − Fₜ₀ − dẏ − ky. The thrust coefficient is the thesis approximation. Effective mass is 436,865 kg, frequency 0.324 Hz and damping ratio 0.01. The computed stiffness and damping are 1,810,493.66 N/m and 17,786.98 N s/m. Displacement is relative to the operating position and positive downwind. With tower dynamics disabled both y and ẏ are zero.
- **Initial conditions.** Manual experiments use 12.1 rpm, or 1.26710903695 rad/s. The rigid and flexible PI files use reference speeds 1.2671090446113 and 1.2671088796199 rad/s respectively. The two speeds differ by less than 0.00000017 rad/s. The PI integrator and tower states start at zero.
- **Integration.** Classical fourth-order Runge–Kutta uses a maximum step of 0.01 s. Wind samples are interpolated linearly during each interval. Ideal steps change on an integration boundary. Rotor angle is the time integral of speed and does not feed back into the equations.

### JavaScript example

The following example runs the flexible LCD1 controller through a wind change and reads its state after one simulated second. The browser has already loaded `plant.js`. For Node, first run `require('./dist/plant.js')` in the package root.

```js
const config = { tower: true, manual: false, wind: 17.24, ...Plant.presets.tower[0] };
const state = Plant.init(config);
Plant.step(state, config, 10);
config.wind = 17.74;
Plant.step(state, config, 1);
const sample = Plant.read(state, config);
console.log(sample.rpm, sample.power, sample.beta, sample.y);
```

`Plant.step` mutates its first argument. An optional fourth argument specifies the end speed of a wind ramp over the interval. Use separate states for concurrent trials. A manual configuration takes `manual: true` and an absolute `pitch` in degrees. Calling `Plant.track(state, config)` explicitly aligns the PI demand with the current blade angle before returning a manual state to automatic control.

## Operating point and linearization

At 17.24 m/s, 19.38° and 12.1 rpm, the nonlinear model gives λ = 4.63038685, Cₚ = 0.1356047021, torque = 4,180,074.36585 N m, net torque = 0.0158489 N m and electrical power = 4.999999825 MW. The thesis gives 0.016 N m in Eq. 47. The local torque slope from centered differences is −2.06813 × 10⁶ N m/(rad/s), consistent with Eq. 48.

The test differentiates rotor and tower accelerations by perturbing each state by ±10⁻⁵ in its native units. Eliminating tower displacement and including the pitch actuator recovers **every printed coefficient** of Eqs. 49 and 100 at the stated precision. Coefficients below are in descending powers of s.

| Plant | Numerator | Denominator |
|---|---|---|
| Rigid | −0.045346374 | 1, 10.04715477, 0.47154769 |
| Flexible | −0.045346374, 0.002109591, −0.18792836 | 1, 10.22979654, 6.45729508, 41.78871974, 1.95422867 |

## Open-loop experiments

Section 3.4 starts from equilibrium, changes one input at 10 s and holds the other fixed. These checks read speed at 160 s with tower coupling disabled.

| Input change | Thesis ω, rad/s | Browser ω, rad/s |
|---|---:|---:|
| +0.2° pitch | 1.247 | 1.246962 |
| +0.5° pitch | 1.216 | 1.216479 |
| +0.2 m/s wind | 1.326 | 1.326178 |
| +0.5 m/s wind | 1.404 | 1.404065 |

For §6.3, the wind changes from 17.24 to 18.24 m/s at 10 s and pitch stays at 19.38°. The simulation ends at 120 s. Steady values are means over (90, 120] s, following the time window in `Results/NEXT Model/Com_vind.m`. The period is the average spacing over five cycles, measured from positive-to-negative velocity crossings.

| Metric | Table 5 | Browser |
|---|---:|---:|
| Mean ΔFₜ, N | 87,537.5 | 87,538.14 |
| Mean y, m | 0.04834 | 0.0483504 |
| Peak y, m | 0.06317 | 0.0637969 |
| Peak absolute velocity, m/s | 0.06347 | 0.0635491 |
| Overshoot from zero, % | 30.65 | 31.947 |
| Period, s | 3.101 | 3.08780 |

The peak displacement changes by 0.000000103 m when the step is reduced from 10 ms to 2.5 ms. The 0.000627 m difference from Table 5 remains.

**Thrust reference discrepancy.** Equation 85 and the final assignment in `param.m` give 657,028.16029186 N. The open-loop SLX refers to the variable FT0. Both closed-loop SLX files store 656,977.35773211 N directly. The browser uses that stored value throughout. It also reproduces the small pre-step thrust residual in §6.3, giving a mean 50.62 N against about 50.7 N reported. Subtracting the measured pre-step mean as in the separate plotting script would give 87,487.53 N. The test additionally sets `equation85: true` to check the alternative parameter-file offset. It gives mean y = 0.0483223 m, a difference of 0.0281 mm.

## Closed-loop tower staircase

The script `Results/NEXT Model/Regulator/Test_model.m` specifies seven 160 s levels at 17.24, 17.74, 18.24, 18.74, 18.24, 17.74 and 17.24 m/s. The first 160 s are excluded. Both the script and the tests evaluate every 0.05 s. Pitch rate uses centered differences of actual pitch and travel is the trapezoidal integral of absolute rate.

| Metric | Table 7 LCD1 | Browser LCD1 | Table 7 ChatGPT | Browser ChatGPT |
|---|---:|---:|---:|---:|
| RMS speed error, rad/s | 0.00082214 | 0.00082470 | 0.0020814 | 0.00208183 |
| Maximum absolute speed error, rad/s | 0.0067061 | 0.00671098 | 0.0078182 | 0.00783248 |
| Peak absolute displacement, m | 0.052157 | 0.0522843 | 0.044489 | 0.0446739 |
| Peak absolute velocity, m/s | 0.043444 | 0.0435678 | 0.03713 | 0.0374014 |
| Maximum pitch rate, °/s | 1.0105 | 0.99671 | 1.0437 | 1.02732 |
| Total pitch travel, ° | 15.868 | 13.24495 | 13.413 | 11.38150 |

**Unresolved discrepancy.** Travel is lower by 16.53% for LCD1 and 15.15% for ChatGPT. The qualitative ranking survives. The selected LCD1 controller reduces rotor error while increasing motion of the pitch system and tower. The archived full-run CSV confirms the Table 7 travel figures.

Both archived models specify `VariableStepAuto`, relative tolerance 10⁻³, automatic absolute tolerances and maximum step, and output refinement 1. The actual solver trajectory is unavailable. Differentiating and integrating the absolute value of a small residual ripple can add travel during long constant-speed periods.

An independent SciPy RK45 solution with a 0.05 s maximum step gives 13.24495° and 11.38149°. Removing that cap and changing only absolute tolerances, expressed as fractions of the maximum absolute state magnitudes from the reference run, gives the following diagnostic results. All runs use relative tolerance 10⁻³. These experiments show sensitivity to solver settings. They cannot establish which settings or other differences caused the historical mismatch.

| Absolute tolerance factor | LCD1 travel, ° | ChatGPT travel, ° |
|---|---:|---:|
| 10⁻⁵ | 13.29 | 11.38 |
| 10⁻⁴ | 13.71 | 11.67 |
| 10⁻³ | 19.12 | 15.88 |

## Rigid controller history

Table 2 selects LCD1 with Nᵢ = 6. The earlier `05_History/2026-06-03_03.06WT/HERE/HERE_PI.slx` contains Kp = 810.095611695220 and Ki = 572.302321247812, which correspond to Nᵢ = 5 in Table 10. The gain pair is available directly from the archive and was never fitted to results. The archived PNGs under `03_Project/Results/Vind` match the RGB pixels embedded in thesis Figures 23–28. Their file timestamps of 2 and 11 June precede the final rigid LCD1 SLX timestamp of 12 June.

| RMS ω error, rad/s | Tables 3–4 | Final Nᵢ = 6 | Archived Nᵢ = 5 |
|---|---:|---:|---:|
| Model 1, 100–700 s | 0.00099605 | 0.000945024 | 0.001002122 |
| Model 2, 100–500 s | 0.00063557 | 0.000603577 | 0.000637398 |
| Model 2, 600–800 s | 0.00016877 | 0.000158292 | 0.000167397 |

The earlier gain pair brings all three RMS values within 0.82% of the tables. The final controller differs by 5.0–6.2%. The independent Python implementation confirms those numerical trends. The date sequence and replay support a possible version difference. They cannot identify the original run conclusively. The app preserves the final design in Table 2.

The separate rigid staircase in `Compare.m` has 100 s levels. The diagnostic script uses these timings and previous-value interpolation. The resulting maximum speed errors are 0.001574 rad/s with Nᵢ = 6, 0.001694 rad/s with Nᵢ = 5, and 0.008459 rad/s with ChatGPT PI. Section 4.5 gives approximately 0.00164 and 0.00846 rad/s.

