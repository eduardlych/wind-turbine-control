"""Optional archive checks. Pass the extracted 03_Project/HERE path."""
import json, subprocess, sys
from pathlib import Path
import numpy as np
from scipy.io import loadmat

here = Path(sys.argv[1])
dist = Path(__file__).resolve().parents[1] / "dist"
for name, variable, profile in [
    ('region3_wind_OP1724_student_dk.mat','v','Wind.data.m1'),
    ('region3_wind_M2_fixed.mat','v_m2','Wind.filteredWind(new Float64Array(source),false)')
]:
    data = loadmat(here/name, squeeze_me=True, variable_names=[variable,'vm_m2'])
    ref = data[variable]
    script = """require('./wind.js');
        const source = JSON.parse(require('node:fs').readFileSync(0,'utf-8'));
        console.log(JSON.stringify(Array.from(""" + profile + ")))"
    sig = json.loads(subprocess.check_output(['node','-e',script],cwd=dist,
                      input=json.dumps(data['vm_m2'].tolist() if 'vm_m2' in data else []).encode()))
    delta = max(abs(ref - sig))
    print(name,len(ref),'max |difference| [m/s]',delta)
    assert delta < 1e-10
