"""Convert .gltf files with embedded (data URI) buffers to binary .glb.

A .glb loads in one request and needs no data: URI fetch, which some hosts' content policies block.
Usage: python3 tools/gltf_to_glb.py <input folder> <output folder> [name ...]
"""
import base64, json, pathlib, struct, sys

def convert(src: pathlib.Path, dst: pathlib.Path):
    d = json.loads(src.read_text(encoding='utf-8'))
    if len(d.get('buffers', [])) != 1 or d.get('images'):
        raise SystemExit(f'{src.name}: only single embedded buffer, no images, is supported')
    uri = d['buffers'][0].pop('uri')
    binary = base64.b64decode(uri.split(',', 1)[1])
    d['buffers'][0]['byteLength'] = len(binary)
    js = json.dumps(d, separators=(',', ':')).encode()
    js += b' ' * (-len(js) % 4)
    binary += b'\0' * (-len(binary) % 4)
    total = 12 + 8 + len(js) + 8 + len(binary)
    out = struct.pack('<III', 0x46546C67, 2, total)
    out += struct.pack('<II', len(js), 0x4E4F534A) + js
    out += struct.pack('<II', len(binary), 0x004E4942) + binary
    dst.write_bytes(out)
    print(f'{src.name} -> {dst.name} ({len(out) // 1024} KB)')

if __name__ == '__main__':
    inp, outp = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
    names = sys.argv[3:] or [p.stem for p in inp.glob('*.gltf')]
    outp.mkdir(parents=True, exist_ok=True)
    for n in names:
        convert(inp / f'{n}.gltf', outp / f'{n}.glb')
