"""Build the no-install ZIP from explicit inputs (builder requires npm ci)."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parents[1]
VERSION = json.loads((ROOT / 'package.json').read_bytes())['version']
NAME = f'atlas-vehicle-picker-{VERSION}'


def digest(data):
    return hashlib.sha256(data).hexdigest()


def build(out):
    status = subprocess.check_output(['git', 'status', '--porcelain'], cwd=ROOT)
    if status:
        raise ValueError('Commit source changes first; place outputs outside the tree or under verification/.')
    commit = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=ROOT, text=True).strip()
    files = {path: (ROOT / source).read_bytes() for path, source in {
        'LICENSE': 'LICENSE', 'README.md': 'kit/README.md',
        'example/index.html': 'kit/example/index.html', 'example/main.mjs': 'kit/example/main.mjs',
        'example/catalog.mjs': 'examples/plain/catalog.mjs',
    }.items()}
    with tempfile.TemporaryDirectory() as tmp:
        bundle = Path(tmp) / 'atlas-vehicle-picker.mjs'
        subprocess.run([ROOT/'node_modules/.bin/esbuild', 'kit/entry.mjs', '--bundle', '--minify',
                        '--format=esm', '--platform=browser', '--target=es2022', f'--outfile={bundle}'], cwd=ROOT, check=True)
        files[bundle.name] = bundle.read_bytes()
    notices = []
    for pkg, license in [('lit','LICENSE'), ('lit-element','LICENSE'), ('lit-html','LICENSE'),
                         ('@lit/reactive-element','LICENSE'), ('valibot','LICENSE.md')]:
        package = ROOT/'node_modules'/pkg
        notices.extend([pkg + '@' + json.loads((package/'package.json').read_bytes())['version'],
                        (package/license).read_text()])
    files['THIRD-PARTY-NOTICES.txt'] = '\n'.join(notices).encode()
    manifest = {'name': NAME, 'version': VERSION, 'sourceCommit': commit, 'lockSHA256': digest((ROOT/'package-lock.json').read_bytes()),
                'files': {k: digest(v) for k,v in sorted(files.items())}}
    files['manifest.json'] = (json.dumps(manifest, indent=2) + '\n').encode()
    files['SHA256SUMS'] = ''.join(f'{digest(v)}  {k}\n' for k,v in sorted(files.items())).encode()
    out.mkdir(parents=True, exist_ok=True)
    archive = out/(NAME+'.zip')
    with zipfile.ZipFile(archive, 'w') as z:
        for path, data in sorted(files.items()):
            info = zipfile.ZipInfo(NAME+'/'+path, (1980,1,1,0,0,0))
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            z.writestr(info, data)
    checksum = f'{digest(archive.read_bytes())}  {archive.name}\n'
    (out/(archive.name+'.sha256')).write_text(checksum)
    print(checksum, end='')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    build(parser.parse_args().output)
