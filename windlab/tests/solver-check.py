"""Independent nonlinear ODE check and numerical sensitivity experiment.

Optional. Run with Python 3, NumPy, SciPy and Node. Only the sampled wind
comes from the app. No Simulink software or external files are required.
The adaptive runs illustrate solver sensitivity. They do not reconstruct
a particular undocumented sequence of Simulink integration steps.
"""
import json
import math
from pathlib import Path
import subprocess

import numpy as np
from scipy.integrate import solve_ivp


def load_wind():
    script = """
        require('./dist/wind.js');
        const profiles = {};
        for (const p of ['m1', 'm2', 'stairs']) {
          profiles[p] = Array.from({length: Wind.duration[p]*20+1},
              (_,i) => Wind.at(p, i*.05));
        }
        console.log(JSON.stringify(profiles));
    """
    project = Path(__file__).resolve().parents[1]
    return json.loads(subprocess.check_output(['node', '-e', script], cwd=project))


# Independent vectorized generation of the original MATLAB lookup surface.
LAMBDA, BETA = np.meshgrid(np.arange(1,151) / 10, np.arange(181) / 2)
Z = 1/(LAMBDA + .08*BETA) - .035/(BETA**3 + 1)
CP = np.clip(np.where(Z > 0, .5176*(116*Z - .4*BETA - 5) * np.exp(-21*Z)
                       + .0068*LAMBDA, 0), 0, .5).tolist()


def lookup(ratio, pitch):
    x = max(0, min(149, 10*ratio - 1))
    y = max(0, min(180, 2*pitch))
    i, j = min(179, int(y)), min(148, int(x))
    u, v = x-j, y-i
    return ((1-v)*((1-u)*CP[i][j] + u*CP[i][j+1])
            + v*((1-u)*CP[i+1][j] + u*CP[i+1][j+1]))


CT_GAIN = .29 / lookup(12.1*2*math.pi/60 * 63 / 17.24, 19.38)
WT = .324*2*math.pi
TOWER = {'LCD1': (148.9421, 55.8162), 'ChatGPT': (165.53, 7.5068)}
RIGID = {
    # Table 10, with gain precision from 03_Project/HERE/HERE_PI.slx
    'Ni=6': (906.706242243536, 587.146826389188),
    # Archived 05_History/2026-06-03_03.06WT/HERE/HERE_PI.slx
    'Ni=5': (810.095611695220, 572.302321247812)
}


def run(profile, signal, gains, *, max_step=.05, atol=1e-6):
    tower = profile == 'stairs'
    omega0 = 1.2671088796199 if tower else 1.2671090446113
    kp, ki = gains
    state = [omega0, 19.38, 0] + ([0, 0] if tower else [])
    end = (len(signal)-1)/20

    def derivative(t, z):
        w, b, integ = z[:3]
        pos, vel = z[3:] if tower else (0, 0)
        i = min(len(signal)-2, int(t*20))
        v = signal[i] + (signal[i+1]-signal[i])*(t*20-i) - vel
        ratio = max(.1, max(.1,w)*63 / max(.1,v))
        cp = lookup(ratio,b)
        scale = .5*1.225*12445.3*v*v
        torque = scale*63*cp/ratio
        thrust = scale*max(.02, min(1.2, CT_GAIN*cp))
        err = w - omega0
        demand = 19.38 + kp*err + integ
        ref = max(0, min(90, demand))
        dz = [(torque-97*43093.55)/4.3858391e7,
              max(-8, min(8, (ref-b)*10)), ki*err+ref-demand]
        if tower:
            dz.extend([vel, (thrust-656977.35773211)/436865
                       - 2*.01*WT*vel - WT*WT*pos])
        return dz

    sol = solve_ivp(derivative, (0,end), state, rtol=1e-3, atol=atol,
                    max_step=max_step, method='RK45')
    if not sol.success:
        raise RuntimeError(sol.message)

    if profile == 'm1':
        t = np.linspace(0, end, 12000)
        windows = [t>=100]
    elif profile == 'm2':
        t = np.arange(len(signal))*.05
        windows = [(t>=100)&(t<=500), (t>=600)&(t<=800)]
    else:
        t = np.arange(len(signal))*.05
        windows = [t>=160]
    error = np.interp(t,sol.t,sol.y[0]) - omega0
    beta = np.interp(t,sol.t,sol.y[1])
    rate = np.gradient(beta,t)
    metrics = {'rms_rad_s': [float(np.sqrt(np.mean(error[w]**2))) for w in windows]}
    if tower:
        w = windows[0]
        late = w & (np.mod(t,160)>80)
        r = abs(rate[w])
        metrics['travel_deg'] = float(np.sum(np.diff(t[w])*(r[1:]+r[:-1])/2))
        metrics['late_mean_abs_rate_deg_s'] = float(np.mean(abs(rate[late])))
    return metrics, np.max(abs(sol.y), axis=1)


if __name__ == '__main__':
    winds = load_wind()
    for profile in ['m1', 'm2']:
        for name, gains in RIGID.items():
            data, _ = run(profile, winds[profile], gains)
            print(profile, name, data, flush=True)
    for name, gains in TOWER.items():
        ref, scales = run('stairs', winds['stairs'], gains)
        print('stairs', name, 'max_step=0.05', ref, flush=True)
        for scale in [1e-5, 1e-4, 1e-3]:
            # Generic, decade-spaced diagnostic sweep. No gains or physical
            # parameters are changed. This does not emulate Simulink AbsTol.
            data, _ = run('stairs', winds['stairs'], gains,
                          max_step=np.inf, atol=scale*scales)
            print('stairs', name, 'adaptive', scale, data, flush=True)
