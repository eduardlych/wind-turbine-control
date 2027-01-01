# WindLab · NREL 5-MW

[**Open the live simulator ↗**](https://eduardlych.github.io/wind-turbine-control/) · [Offline ZIP](https://eduardlych.github.io/wind-turbine-control/WindLab-Offline.zip) · [Validation PDF](verification/WindLab-Validation.pdf) · [Back to the project](../)

[![Two pitch controllers responding to the same turbulent wind in WindLab](../figures/windlab.png)](https://eduardlych.github.io/wind-turbine-control/)

WindLab recreates the Region 3 pitch experiments from Eduard Lych’s DTU bachelor thesis *Modellering og regulering af en vindmølle*, 26 June 2026. **LCD1 PI** is the frequency-based design. **ChatGPT PI** is the fixed tuning called **Search** in the [Python experiments](../EXPERIMENTS.md).

## Choose an experiment

| Question | Setup | What to watch |
| --- | --- | --- |
| Which controller rejects turbulence better? | Model 1 → Compare → Finish run | Compare the RMS speed error and the pitch travel over 100–700 s. |
| Does the answer change with wind speed? | Model 2 → Compare → Finish run | Read the separate low- and high-wind results under the comparison table. |
| How far does the tower move? | Tower test → Simulator | The +1 m/s step starts at 10 s. The peak is about 64 mm. |
| How does tuning affect stability? | Tower dynamics on → Frequency analysis | Change Ki and inspect crossover, phase margin and the 2% settling band. |

The full-run thesis comparison appears for the original profiles and gains. Use **Reset all** to return to the original Model 1 experiment after tuning.

## Run locally

[Download the offline ZIP](https://eduardlych.github.io/wind-turbine-control/WindLab-Offline.zip) and extract it. Double-click `WindLab-NREL-5MW.html` to run the simulator. The ZIP includes a quick start, validation report and a comparison CSV. From a local clone, you can also open [dist/index.html](dist/index.html). Keep the files in that folder together. The portable file embeds the scripts, styles, typeface and font licence. No server, account, installation or internet connection is needed to run it. Export results before closing the page or switching experiments.

## First experiments

1. **Compare the published controllers.** The simulator opens at 130 s of a computed turbulent run with tower dynamics enabled. The history starts at 0 s. Select **Compare → Finish run** to compute the full 700 s experiment. Inspect RMS speed error, peak tower motion and total pitch travel. Click **Export CSV** to save both controllers in one file.
2. **Investigate a gust.** Choose **Constant wind**, set the inflow and choose pulse amplitude and duration beside **Inject gust**. Select a signal and hover over the plot. A one-cosine pulse is an interactive test input. The combined wind is limited to 11.4–25 m/s. Moving the wind control holds a constant speed from that instant.
3. **Observe structural motion.** Select **Tower test**. The pitch stays at 19.38° and the wind increases by 1 m/s at 10 s. Follow the signed downwind displacement. Prefer the plot for millimetre-scale motion on a 90 m tower. Drag the scene to orbit or use the camera selector and zoom. Rotor azimuth integrates simulated speed. Blade pitch follows actuator position.
4. **Tune the loop.** Select a PI path and change Kp and Ki. The error is measured in rad/s and controller demand in degrees. Setting Ki to zero clears the integrator. **Frequency analysis** shows the two linear loops and reference steps. Try Kp = 906.71 and Ki = 587.15 with the flexible tower to reproduce the unstable cross-application in Chapter 7. Use **Reset all** to return to the original experiment.
5. **Test open-loop pitch.** Select **Manual** to clone the selected plant’s instantaneous state and set an absolute pitch reference. Both PI plants continue in parallel. Selecting a PI again returns to that plant. Manual history can have gaps.

Space toggles playback outside form controls. The circular arrow rewinds to 0 s with current settings. A profile change starts fresh history. Switching **Tower dynamics** also loads the matching controller pair. Click a legend entry to hide or restore a trace. Use Esc to exit an enlarged panel.

## What the outputs represent

- Nonlinear runs use a clipped 181 × 150 Cp table, constant generator torque, pitch saturation, a rate-limited 0.1 s actuator, PI back-calculation and an optional first fore–aft tower mode. The numerical solver uses RK4 with 10 ms steps. Electrical power can exceed the nominal 5 MW. Region 3 assumptions exclude start-up, shutdown, blade flexibility and drivetrain torsion.
- Linear metrics use Eqs. 49 and 100 at 17.24 m/s, 19.38° and 12.1 rpm, including the actuator once. The Bode curves change with gains and tower model. Overshoot and 2% settling describe a normalized reference step. Gust rejection belongs to the nonlinear time history. Infinite gain margin denotes no finite phase crossover. A dash indicates a missing or unresolved metric.
- The CSV uses comma separators and decimal points. Each row has six shared fields and 15 per branch, with units in the headers. Tower displacement is in metres in the file and millimetres on screen. The 20 Hz grid includes the initial sample. A 700 s run has 14,001 rows before the header is counted. Constant-wind history keeps up to one hour, dropping the oldest minute when full.
- The 3D projection uses the NREL report’s reference geometry, chord, twist, tilt and precone. Airfoil surfaces, surroundings and wind tracers illustrate the motion. Aerodynamics come from the thesis equations. See J. Jonkman et al., [*Definition of a 5-MW Reference Wind Turbine for Offshore System Development*](https://doi.org/10.2172/947422), NREL/TP-500-38060 (2009), Tables 1-1 and 3-1.

## Evidence and limits

See [plant notes](tests/plant-notes.md) for all six SLX file names, signs, limits, reference thrust, solver checks and historical gains. The [analysis notes](tests/analysis-notes.md) give the transfer functions, margin calculations and independent linear checks. The [validation report](verification/WindLab-Validation.pdf) summarizes the comparison. Selected [MATLAB scripts](../matlab/), [models](../models/) and [results](../results/) are available in the main project. The complete historical archive and thesis PDF are not included.

[Comparison CSV](verification/comparison.csv) contains signed differences against Tables 3, 4 and 7–9. [Replay JSON](verification/replay.json) holds the nonlinear outputs for the two controllers in LCD1, ChatGPT order. Each all-window result excludes the first 100 s of turbulent wind or the first 160 s of the flexible staircase. Model 2 uses wind bands below 16.74 and above 17.74 m/s with a flexible tower, and time windows 100–500 and 600–800 s for a rigid tower. The report follows the original 12,000-point or 50 ms evaluation grids. The live comparison uses the 20 Hz export grid throughout.

The synthetic profiles use seed 7. Model 1 reproduces the saved trace. The archived Model 2 MAT file has an older mean trajectory. The simulator follows the final vindmodel2.m script with 14.90 and 23.30 m/s targets. The MAT check supplies the stored mean to the independent filter replay. The controller label “ChatGPT PI” identifies the fixed second thesis design. Both tunings run entirely in JavaScript.

Flexible-tower RMS speed errors agree within 0.32% of the published results. Two differences matter when interpreting the runs. Rigid LCD1 RMS errors are 5.03–6.21% lower with the final gains. The earlier archived gain set gives closer values. Flexible staircase pitch travel is 15.15–16.53% lower than Table 7. The exact reasons for both differences remain unresolved. The original gains and model coefficients have been preserved. Validation compares software simulations and published values. MATLAB and Simulink were not executed during these checks.

## Rebuild the portable app

Run the following commands from the **repository root**. Use Python 3 and the standard library. On Windows, `py -3` also works.

```sh
cd windlab
python3 build.py
```

The build produces `WindLab-NREL-5MW.html` in this directory. The optional first argument sets a different output path. The live site serves the same portable file as `index.html` on the separate `gh-pages` branch. After changing the simulator on `main`, rebuild the HTML and update both the page and the copy in `WindLab-Offline.zip` on that branch.

## Reproduce the checks

[![WindLab checks](https://github.com/eduardlych/wind-turbine-control/actions/workflows/windlab.yml/badge.svg?branch=main)](https://github.com/eduardlych/wind-turbine-control/actions/workflows/windlab.yml)

Use Node.js 20+ for the JavaScript checks. Run these commands from the **windlab directory** after building. The core tests have no third-party JavaScript dependencies. Use a POSIX shell or Windows Command Prompt for the redirected files.

```sh
node tests/plant-test.js
node tests/analysis-test.js
node tests/rotor-test.js
node tests/rigid-history.js
node tests/replay.js > fresh-replay.json
python3 tests/compare-results.py fresh-replay.json > fresh-comparison.csv
```

Independent Python checks use NumPy and SciPy. Source audits additionally require the original archive or extracted HERE directory. The optional figure audit uses PyMuPDF and Pillow.

```sh
python3 tests/analysis-reference.py
python3 tests/solver-check.py
python3 tests/plant-source.py "/path/to/original.zip" --figures
python3 tests/wind-source.py "/path/to/03_Project/HERE"
```

Optional Canvas tests use the development packages listed below. They exercise real rendering and simulated DOM events. Desktop and narrow canvas checks cover controller changes, the full run and CSV payload. Separate checks in Chrome on GitHub Pages covered the desktop layout, tower switch, Bode plots, a full Model 1 run and the CSV download event.

```sh
npm install --no-save sax@1.6.1 @napi-rs/canvas@0.1.100
node tests/rotor-test.js --pixels
node tests/ui-test.js
node tests/ui-test.js ./WindLab-NREL-5MW.html
```

## Reading the plots

![Open-loop gain against angular frequency in rad/s for the flexible tower](../figures/windlab-gain.png)

![Open-loop phase against angular frequency in rad/s for the flexible tower](../figures/windlab-phase.png)

**Teal** marks LCD1 PI and **orange** marks ChatGPT PI. Look near 0.75 rad/s for the unity-gain crossings. The feature near 2 rad/s comes from the tower mode. The continuous phase branch can extend below −360°.

## Source map

| File under dist | Responsibility |
|---|---|
| index.html, style.css | English dashboard, controls and responsive layout |
| plant.js | Nonlinear state, PI, lookup table, actuator and integrator |
| wind.js | Deterministic wind synthesis, step tests and gust pulse |
| analysis.js | Linear response, stability, margins and time metrics |
| rotor.js | Mesh projection, shading, camera and tower motion |
| plots.js | Interactive time and frequency plots |
| app.js | Synchronized runs, controls, comparisons and CSV |
| Inter.woff2, OFL.txt | Local typeface and its SIL Open Font License |
