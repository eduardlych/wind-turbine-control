# SPDX-License-Identifier: MIT
# SPDX-FileCopyrightText: 2026 Eduard Lych
"""Region 3 simulation rebuilt from the BSc project equations, in SI units and degrees."""
from functools import lru_cache
from math import exp, isfinite, pi, sqrt
from pathlib import Path
from typing import NamedTuple

HERE = Path(__file__).resolve().parent
GAINS = {"LCD1": (148.9421, 55.8162), "Search": (165.53, 7.5068)}
WIND_DT = 0.05
SPEED_REF = 1.2671088796199  # rad/s
PITCH_0 = 19.38              # degrees
WIND_0 = 17.24               # m/s
RADIUS = 63.0
DYNAMIC_AREA = 0.5 * 1.225 * 12445.3  # density times swept area / 2
TORQUE_LOAD = 97 * 43093.55
INERTIA = 4.3858391e7
TOWER_MASS = 240000 + 110000 + 0.25 * 347460
TOWER_W = 2 * pi * 0.324
STIFFNESS = TOWER_MASS * TOWER_W**2
DAMPING = 2 * 0.01 * TOWER_MASS * TOWER_W
THRUST_0 = 656977.35773211  # N, constant in the tower block


def clip(x, low, high):
    return min(max(x, low), high)


@lru_cache(maxsize=None)
def coefficient_node(i, j):
    """Empirical power coefficient on the original 0.5° by 0.1 grid."""
    beta, ratio = i / 2, j / 10
    inverse = 1 / (ratio + 0.08 * beta) - 0.035 / (beta**3 + 1)
    if inverse <= 0:
        return 0.0
    value = 0.5176 * (116 * inverse - 0.4 * beta - 5) * exp(-21 * inverse)
    return clip(value + 0.0068 * ratio, 0, 0.5)


def power_coefficient(beta, ratio):
    """Bilinear interpolation with clipped inputs."""
    x = clip(beta * 2, 0, 180)
    y = clip(ratio * 10, 1, 150)
    i, j = min(int(x), 179), min(int(y), 149)
    u, v = x - i, y - j
    a = (1 - u) * coefficient_node(i, j) + u * coefficient_node(i + 1, j)
    b = (1 - u) * coefficient_node(i, j + 1) + u * coefficient_node(i + 1, j + 1)
    return a * (1 - v) + b * v


THRUST_SCALE = 0.29 / power_coefficient(PITCH_0, SPEED_REF * RADIUS / WIND_0)


def derivatives(state, wind, gains):
    omega, beta, integral, displacement, velocity = state
    kp, ki = gains
    # Positive speed error commands more pitch, reducing rotor torque.
    error = omega - SPEED_REF
    command = PITCH_0 + kp * error + integral
    requested = clip(command, 0, 90)
    integral_rate = ki * error + (requested - command)  # back-calculation gain 1/s
    pitch_rate = clip((requested - beta) / 0.10, -8, 8)

    relative_wind = max(0.1, wind - velocity)
    ratio = max(0.1, RADIUS * max(0.1, omega) / relative_wind)
    cp = power_coefficient(beta, ratio)
    ct = clip(THRUST_SCALE * cp, 0.02, 1.20)
    force = DYNAMIC_AREA * relative_wind**2
    acceleration = (force * RADIUS * cp / ratio - TORQUE_LOAD) / INERTIA
    load = force * ct - THRUST_0 - STIFFNESS * displacement - DAMPING * velocity
    return acceleration, pitch_rate, integral_rate, velocity, load / TOWER_MASS


def advance(state, derivative, step):
    return tuple(x + step * dx for x, dx in zip(state, derivative))


def simulate(wind, gains, subdivisions=2):
    """Integrate with RK4 and linearly interpolated wind, returning each wind tick."""
    if type(subdivisions) is not int or subdivisions < 1:
        raise ValueError("subdivisions must be a positive integer")
    if len(wind) < 2:
        raise ValueError("At least two wind samples are required")
    if not all(map(isfinite, wind)):
        raise ValueError("Wind samples must be finite")
    if len(gains) != 2 or not all(map(isfinite, gains)):
        raise ValueError("Expected a finite pair of PI gains")
    state = (SPEED_REF, PITCH_0, 0.0, 0.0, 0.0)
    yield state
    dt = WIND_DT / subdivisions
    for start, end in zip(wind, wind[1:]):
        delta = (end - start) / subdivisions
        for sub in range(subdivisions):
            v = start + sub * delta
            a = derivatives(state, v, gains)
            b = derivatives(advance(state, a, dt / 2), v + delta / 2, gains)
            c = derivatives(advance(state, b, dt / 2), v + delta / 2, gains)
            d = derivatives(advance(state, c, dt), v + delta, gains)
            step = ((p + 2*q + 2*r + s) / 6 for p, q, r, s in zip(a, b, c, d))
            state = advance(state, step, dt)
        yield state


def wind_series():
    lines = (HERE / 'data/wind.csv').read_text(encoding="ascii").splitlines()
    if len(lines) != 14002 or lines[0] != "wind_m_s":
        raise ValueError("Profile 1 needs a wind_m_s header and 14,001 samples")
    return [float(s) for s in lines[1:]]


class Sample(NamedTuple):
    time_s: float
    error_rad_s: float
    pitch_deg: float
    rate_deg_s: float
    tower_m: float


def samples(states, count=None):
    """Align the outputs and differentiate pitch before trimming the warm-up."""
    n = len(states)
    if count is None:
        count = n
    if n < 2 or count < 2:
        raise ValueError("At least two samples are required")
    dt = (n - 1) * WIND_DT / (count - 1)

    def interpolate(i):
        if count == n:
            return states[i]
        x = i * (n - 1) / (count - 1)
        j = min(int(x), n - 2)
        u = x - j
        return tuple((1 - u)*a + u*b for a, b in zip(states[j], states[j + 1]))

    grid = [interpolate(i) for i in range(count)]
    for i, (omega, beta, _, tower, _) in enumerate(grid):
        left, right = max(0, i - 1), min(count - 1, i + 1)
        rate = (grid[right][1] - grid[left][1]) / ((right - left) * dt)
        yield Sample(i * dt, omega - SPEED_REF, beta, rate, tower)


def score(trace, start_s):
    """Score the selected window on the uniformly spaced output grid."""
    window = [s for s in trace if s.time_s >= start_s]
    if len(window) < 2:
        raise ValueError("The evaluation window needs at least two samples")
    dt = (window[-1].time_s - window[0].time_s) / (len(window) - 1)
    if not all(all(map(isfinite, s)) for s in window):
        raise ValueError("Non-finite simulation output")
    rates = [abs(s.rate_deg_s) for s in window]
    travel = dt * (sum(rates) - 0.5 * (rates[0] + rates[-1]))
    rms = sqrt(sum(s.error_rad_s**2 for s in window) / len(window))
    return rms, travel, max(rates), max(abs(s.tower_m) for s in window)


def metrics(states):
    """Profile 1 uses the 12,000-point analysis grid from run_thesis.m."""
    return score(samples(states, 12000), 100)


if __name__ == "__main__":
    wind = wind_series()
    print("Design   RMS error (rad/s)    Travel (deg)    Peak rate (deg/s)    Peak tower (m)")
    for name, gains in GAINS.items():
        rms, travel, peak_rate, peak_tower = metrics(list(simulate(wind, gains)))
        print(f"{name:<8s} {rms:>17.7f} {travel:>15.2f} {peak_rate:>20.4f} {peak_tower:>17.6f}")
