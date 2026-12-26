"""Only public runtime assets are staged. Build a repeatable recovery ZIP."""
from hashlib import sha256
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED
import sys

ROOT = Path(__file__).resolve().parent
WEB = """
.nojekyll index.html style.css app.mjs worker.mjs engine.mjs format.mjs examples/portal.json
""".split()
FILES = WEB + """
README.md ACCEPTANCE.md DATA.md REPORT.md runtime.lock requirements.txt release.py browser.py
cli.mjs verify.mjs oracle.py bridge.mjs benchmark.mjs prepare.py examples/broken.csv
examples/mirror.csv check-cli.py evidence/demo.json evidence/comparison.json
inclusion.mjs evidence/inclusion.json evidence/oracle.json evidence/time.json evidence/source.json evidence/stress.json
""".split()
def get(name):
    file = ROOT/name
    if file.resolve() != file or not file.is_file():
        raise ValueError(name)
    return file.read_bytes()


def stage(folder):
    folder.mkdir(parents=True)
    for name in WEB:
        p = folder/name
        p.parent.mkdir(exist_ok=True)
        p.write_bytes(get(name))


def build(dest):
    data = {name: get(name) for name in sorted(FILES)}
    data['MANIFEST.sha256'] = ''.join(
        f'{sha256(buf).hexdigest()}  {name}\n' for name, buf in data.items()).encode()
    with ZipFile(dest, 'x') as z:
        for name, buf in data.items():
            info = ZipInfo(f'PlotEcho/{name}', (2026, 12, 27, 2, 30, 0))
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            z.writestr(info, buf, compress_type=ZIP_DEFLATED, compresslevel=9)
    print(sha256(dest.read_bytes()).hexdigest(), dest.name)


if __name__ == '__main__':
    if len(sys.argv) == 3 and sys.argv[1] == '--site':
        stage(Path(sys.argv[2]))
    elif len(sys.argv) == 2:
        build(Path(sys.argv[1]))
    else:
        raise SystemExit('release.py NEW.zip or release.py --site NEW_DIRECTORY')
