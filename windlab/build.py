"""Pack the static app into a single local HTML file, using only Python 3."""
import base64
import re
from pathlib import Path
from sys import argv

root = Path(__file__).resolve().parent
src = root / 'dist'
output = Path(argv[1]) if len(argv) > 1 else root / 'WindLab-NREL-5MW.html'
read = lambda name: (src / name).read_text(encoding="utf-8")
font = base64.b64encode((src / 'Inter.woff2').read_bytes()).decode('ascii')
css = read('style.css').replace("url('Inter.woff2')", "url('data:font/woff2;base64,"+font+"')")
html = read('index.html').replace('<link rel="stylesheet" href="style.css">', '<style>\n'+css+'\n</style>')
def inline(match):
    code = read(match.group(1))
    assert '</script' not in code.lower()
    return '<script>\n' + code + '\n</script>'
html, count = re.subn(r'<script src="([a-z]+\.js)"></script>', inline, html)
assert count == 6 and 'src="' not in html and 'href="style.css"' not in html
html = html.replace('</body>', '<!--\nInter font license\n'+read('OFL.txt').replace('--','- -')+'\n-->\n</body>')
output.write_text(html, encoding="utf-8")
print(output.name, output.stat().st_size, "bytes")
