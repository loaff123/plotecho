"""Process-level corruption, round trip and refusal tests. Run from the source root."""
from pathlib import Path
from tempfile import TemporaryDirectory
import json
import subprocess


def call(*args, fail=False):
    r = subprocess.run(['node', 'cli.mjs', *args], capture_output=True, timeout=15)
    if fail:
        assert r.returncode == 2 and r.stderr and not r.stdout, args
        return r.stderr
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


with TemporaryDirectory() as root:
    tmp = Path(root)
    out = tmp/'export'
    report = call('demo', out)
    assert call('sample', 'P476-P487') == report
    panel = out/'panel.csv'
    original = panel.read_bytes()
    trusted = tmp/'saved.csv'
    trusted.write_bytes(original)
    assert call('check', trusted, out)['verified']
    call('demo', out, fail=True)
    assert len(list(out.iterdir())) == 5
    for file in sorted(out.iterdir()):
        clean = file.read_bytes()
        file.write_bytes(clean + b'!')
        assert b'Mismatch' in call('check', trusted, out, fail=True)
        file.write_bytes(clean)
    call('check', 'examples/mirror.csv', out, fail=True)
    call('sample', 'P000-P001', fail=True)
    call('run', 'examples/broken.csv', fail=True)
    call('run', tmp, fail=True)
    for bad in [b'\xff', b'X'*800001, b'plot,fixed,earlier,later\nA,0,A,A\nA,1,B,X\n']:
        trusted.write_bytes(bad)
        call('run', trusted, fail=True)
    ids = [str(i).zfill(30) for i in range(128)]
    basket = ' '.join(ids)
    trusted.write_text('plot,fixed,earlier,later\n'+''.join(
        f'{i},0,{basket},{basket}\n' for i in ids[:96]))
    assert trusted.stat().st_size == 765049
    result = call('run', trusted, tmp/'large')
    assert result['halfOrMinimum']['total'] == '6435067013866298908421603100'
    assert call('check', tmp/'large/panel.csv', tmp/'large')['verified']
print('Five altered exports rejected. CLI checks and 765049-byte panel replay passed.')
