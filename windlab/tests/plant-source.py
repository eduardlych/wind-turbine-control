"""Audit original project ZIP. Optional figure comparison needs PyMuPDF and Pillow.

Run python tests/plant-source.py path-to-original-zip [--figures].
No files are extracted and no MATLAB code is executed.
"""
from argparse import ArgumentParser
from io import BytesIO
from pathlib import Path
from xml.etree import ElementTree
from zipfile import ZipFile
import json
import subprocess


def fields(element):
    return {p.get('Name'):p.text for p in element.findall('.//P')}


def inspect_slx(source, path, gains=None):
    info=source.getinfo(path)
    with ZipFile(BytesIO(source.read(info))) as slx:
        root=ElementTree.fromstring(slx.read('simulink/systems/system_root.xml'))
        config=fields(ElementTree.fromstring(slx.read('simulink/configSet0.xml')))
        assert config['SolverName']=='VariableStepAuto'
        assert float(config['RelTol'])==.001
        assert config['AbsTol']==config['MaxStep']=='auto'
        assert config['Refine']=='1'
        print(path,info.date_time[:3],config['SolverName'],end=' ')
        aero=ElementTree.fromstring(slx.read('simulink/systems/system_1.xml'))
        grid=fields(aero.find("Block[@BlockType='Lookup_n-D']"))
        assert grid['Table']=='Cp_table' and grid['ExtrapMethod']=='Clip'
        if gains:
            pi=fields(root.find("Block[@Name='PID Controller']"))
            assert pi['Controller']=='PI' and pi['Form']=='Parallel'
            assert pi['TimeDomain']=='Continuous-time'
            assert pi['AntiWindupMode']=='back-calculation' and pi['Kb']=='1'
            assert float(pi['UpperSaturationLimit'])==70.62
            assert float(pi['LowerSaturationLimit'])==-19.38
            assert (float(pi['P']),float(pi['I']))==gains
            print('Kp',pi['P'],'Ki',pi['I'],end=' ')
        if 'dynamik' in path:
            tower=ElementTree.fromstring(slx.read('simulink/systems/system_149.xml'))
            offset=fields(tower.find("Block[@Name='Ft0']"))['Value']
            assert offset==('656977.35773211' if gains else 'FT0')
            print('F_T0',offset,end=' ')
        print()


def verify_figures(source):
    import fitz
    from PIL import Image,ImageChops
    pdfs=[n for n in source.namelist() if n.startswith('01_DTU/') and n.lower().endswith('.pdf')]
    assert len(pdfs)==1, 'Expected one submitted PDF under 01_DTU'
    pdf=fitz.open(stream=source.read(pdfs[0]),filetype='pdf')
    for num,page,name in [
        (23,46,'Test1/wind1_rotorhastighed.png'),
        (24,46,'Test1/wind1_pitchreference.png'),
        (25,47,'Test1/wind1_pitchhastighed.png'),
        (26,49,'Test2/wind2_rotorhastighed.png'),
        (27,50,'Test2/wind2_rotorhastighed_low_wind.png'),
        (28,51,'Test2/wind2_rotorhastighed_hoj_wind.png')
    ]:
        info=source.getinfo('03_Project/Results/Vind/'+name)
        with Image.open(BytesIO(source.read(info))) as plot:
            for img in pdf[page].get_images():
                if plot.size!=tuple(img[2:4]):
                    continue
                embedded=Image.open(BytesIO(pdf.extract_image(img[0])['image']))
                if ImageChops.difference(embedded.convert('RGB'),plot.convert('RGB')).getbbox() is None:
                    print('Figure',num,'RGB identical',info.date_time[:3],name)
                    break
            else:
                raise AssertionError('No match for '+name)
    pdf.close()


if __name__=='__main__':
    parser=ArgumentParser(description=__doc__)
    parser.add_argument('archive',type=Path)
    parser.add_argument('--figures',action='store_true')
    args=parser.parse_args()
    project=Path(__file__).resolve().parents[1]
    command="require('./dist/plant.js');console.log(JSON.stringify(Plant.presets))"
    presets=json.loads(subprocess.check_output(['node','-e',command],cwd=project))
    with ZipFile(args.archive) as source:
        for path,kind,index in [
            ('HERE',None,None),('HERE_dynamik',None,None),
            ('HERE_PI','rigid',0),('HERE_PI_GPT','rigid',1),
            ('HERE_dynamik_PI','tower',0),('HERE_dynamik_GPT','tower',1)
        ]:
            gains=None
            if kind:
                pair=presets[kind][index]
                gains=(pair['kp'],pair['ki'])
            inspect_slx(source,'03_Project/HERE/'+path+'.slx',gains)
        inspect_slx(source,'05_History/2026-06-03_03.06WT/HERE/HERE_PI.slx',
                    (810.095611695220,572.302321247812))
        if args.figures:
            verify_figures(source)
