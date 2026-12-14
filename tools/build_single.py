"""Bundle index.html, src/*.js and the weapon models into one self-contained HTML file (dist/ostrom.html).

Used for hosts that take a single page. GitHub Pages serves the repo as-is and does not need this.
Usage: python3 tools/build_single.py
"""
import base64, json, re, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
html = (root / 'index.html').read_text(encoding='utf-8')
world = (root / 'src/world.js').read_text(encoding='utf-8')
main = (root / 'src/main.js').read_text(encoding='utf-8')
world = re.sub(r'\nexport \{[^}]*\};\s*$', '\n', world)
imports = [l for l in main.splitlines() if l.startswith('import ') and './world.js' not in l]
body = '\n'.join(l for l in main.splitlines() if not l.startswith('import '))
bundle = '\n'.join(imports) + '\n' + world + '\n' + body
tag = '<script type="module" src="src/main.js"></script>'
assert tag in html
models = {p.relative_to(root / 'assets').with_suffix('').as_posix(): base64.b64encode(p.read_bytes()).decode() for p in sorted((root / 'assets').rglob('*.glb'))}
inline = '<script>globalThis.OSTROM_INLINE_ASSETS=' + json.dumps(models) + ';</script>\n'
out = html.replace(tag, inline + '<script type="module">\n' + bundle + '\n</script>')
(root / 'dist').mkdir(exist_ok=True)
(root / 'dist/ostrom.html').write_text(out, encoding='utf-8')
print('dist/ostrom.html', len(out) // 1024, 'KB')
