"""Generate signed thesis comparisons on stdout using the replay JSON."""
import csv, json, sys
from pathlib import Path
src = Path(sys.argv[1]) if len(sys.argv)>1 else Path(__file__).resolve().parents[1]/'verification/replay.json'
runs = json.loads(src.read_text(encoding="utf-8"))
writer = csv.writer(sys.stdout, lineterminator="\n")
writer.writerow(["table","experiment","window","controller","metric","unit","thesis","simulation","relative_difference_percent"])
def emit(table, experiment, region, metric, unit, a, b):
    for controller, value, group in zip(("LCD1","ChatGPT"),(a,b),runs[experiment]):
        actual = group[region][metric]
        writer.writerow([table,experiment,region,controller,metric,unit,value,format(actual,'.12g'),format(100*(actual/value-1),'.8f')])
for args in [
    (3,"rigid_m1","all",0.00099605,0.013047),
    (4,"rigid_m2","low",0.00063557,0.0099444),
    (4,"rigid_m2","high",0.00016877,0.0020472),
    (7,"tower_stairs","all",0.00082214,0.0020814),
    (8,"tower_m1","all",0.0087305,0.019433),
    (9,"tower_m2","low",0.0065594,0.018967),
    (9,"tower_m2","high",0.0022141,0.011763)]:
    emit(*args[:3],"rms","rad/s",*args[3:])
emit(7,"tower_stairs","all","peakY","m",.052157,.044489)
emit(7,"tower_stairs","all","travel","deg",15.868,13.413)
