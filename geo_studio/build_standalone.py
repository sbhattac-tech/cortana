"""Bundle index.html + css + js into one self-contained file: dist/geo_studio_standalone.html"""
import re, pathlib, datetime
root = pathlib.Path(__file__).parent
html = (root/'index.html').read_text(encoding='utf8')
def css(m): return '<style>\n' + (root/m.group(1)).read_text(encoding='utf8') + '\n</style>'
def js(m):
    code = (root/m.group(1)).read_text(encoding='utf8').replace('</script', '<\\/script')
    return f'<script>/* ---- {m.group(1)} ---- */\n{code}\n</script>'
html = re.sub(r'<link rel="stylesheet" href="([^"]+)">', css, html)
html = re.sub(r'<script src="([^"]+)"></script>', js, html)
assert 'src="js/' not in html and 'href="css/' not in html
stamp = datetime.datetime.now().strftime('%Y-%m-%d %H:%M')
html = html.replace('<head>', f'<head>\n<!-- GEO Studio standalone build {stamp} -->', 1)
out = root/'dist'/'geo_studio_standalone.html'; out.parent.mkdir(exist_ok=True); out.write_text(html, encoding='utf8')
print(out, f'{out.stat().st_size/1024:.0f} KB')
