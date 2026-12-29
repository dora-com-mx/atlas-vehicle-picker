"""Build the no-install ZIP from explicit inputs (builder requires npm ci)."""
import argparse
import base64
import io
import os
import tarfile
import hashlib
import json
from pathlib import Path
import subprocess
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parents[1]


def digest(data):
    return hashlib.sha256(data).hexdigest()


def verify_dependencies(root, cache):
    """Check this POSIX, flat npm ci --ignore-scripts tree before running esbuild."""
    modules = root / 'node_modules'
    expected = {modules / '.package-lock.json'}  # npm-generated, not a build input
    links = {}
    for key, spec in json.loads((root / 'package-lock.json').read_bytes())['packages'].items():
        if not key:
            continue
        package = root / key
        if spec.get('optional') and not package.exists():
            continue
        algo, sri = spec['integrity'].split('-', 1)
        if algo != 'sha512':
            raise ValueError(f'unsupported lock integrity: {key}')
        h = base64.b64decode(sri, validate=True).hex()
        raw = (cache / '_cacache/content-v2/sha512' / h[:2] / h[2:4] / h[4:]).read_bytes()
        if hashlib.sha512(raw).hexdigest() != h:
            raise ValueError(f'cached tarball differs from lock: {key}')
        with tarfile.open(fileobj=io.BytesIO(raw), mode='r:gz') as archive:
            for member in archive:
                if member.isdir():
                    continue
                parts = member.name.split('/')
                if not member.isfile() or len(parts) < 2 or any(p in ('', '.', '..') for p in parts):
                    raise ValueError(f'unsupported tar member: {member.name}')
                path = package.joinpath(*parts[1:])
                if path in expected or not path.is_file() or path.is_symlink() or path.read_bytes() != archive.extractfile(member).read():
                    raise ValueError(f'installed dependency differs: {path.relative_to(root)}')
                expected.add(path)
        for name, target in spec.get('bin', {}).items():
            links[modules / '.bin' / name] = package / target
    for path in modules.rglob('*'):
        if path.is_symlink():
            if path not in links or path.resolve(strict=True) != links[path].resolve(strict=True):
                raise ValueError(f'unexpected dependency link: {path}')
        elif not path.is_dir() and (path not in expected or not path.is_file()):
            raise ValueError(f'unexpected installed dependency: {path}')
    if modules.is_symlink() or not all(p.is_symlink() for p in links):
        raise ValueError('unexpected npm install layout')


def build(out, root, cache):
    version = json.loads((root / 'package.json').read_bytes())['version']
    name = f'vehicle-picker-{version}'
    status = subprocess.check_output(['git', 'status', '--porcelain'], cwd=root)
    if status:
        raise ValueError('Commit source changes first; place outputs outside the tree or under verification/.')
    commit = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=root, text=True).strip()
    if any(os.environ.get(k) for k in ('NODE_PATH', 'NODE_OPTIONS', 'ESBUILD_BINARY_PATH')):
        raise ValueError('external Node/esbuild overrides are not build inputs')
    verify_dependencies(root, cache)
    files = {path: (root / source).read_bytes() for path, source in {
        'LICENSE': 'LICENSE', 'README.md': 'kit/README.md',
        'example/index.html': 'kit/example/index.html', 'example/main.mjs': 'kit/example/main.mjs',
        'example/catalog.mjs': 'examples/plain/catalog.mjs',
    }.items()}
    with tempfile.TemporaryDirectory() as tmp:
        bundle = Path(tmp) / 'vehicle-picker.mjs'
        subprocess.run([root/'node_modules/.bin/esbuild', 'kit/entry.mjs', '--bundle', '--minify',
                        '--format=esm', '--platform=browser', '--target=es2022', f'--outfile={bundle}'], cwd=root, check=True)
        files[bundle.name] = bundle.read_bytes()
        # Existing hosts may copy only this file, so it must remain standalone.
        files['atlas-vehicle-picker.mjs'] = files[bundle.name]
    notices = []
    for pkg, license in [('lit','LICENSE'), ('lit-element','LICENSE'), ('lit-html','LICENSE'),
                         ('@lit/reactive-element','LICENSE'), ('valibot','LICENSE.md')]:
        package = root/'node_modules'/pkg
        notices.extend([pkg + '@' + json.loads((package/'package.json').read_bytes())['version'],
                        (package/license).read_text()])
    files['THIRD-PARTY-NOTICES.txt'] = '\n'.join(notices).encode()
    manifest = {'name': name, 'version': version, 'sourceCommit': commit, 'lockSHA256': digest((root/'package-lock.json').read_bytes()),
                'files': {k: digest(v) for k,v in sorted(files.items())}}
    files['manifest.json'] = (json.dumps(manifest, indent=2) + '\n').encode()
    files['SHA256SUMS'] = ''.join(f'{digest(v)}  {k}\n' for k,v in sorted(files.items())).encode()
    out.mkdir(parents=True, exist_ok=True)
    archive = out/(name+'.zip')
    with zipfile.ZipFile(archive, 'w') as z:
        for path, data in sorted(files.items()):
            info = zipfile.ZipInfo(name+'/'+path, (1980,1,1,0,0,0))
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            z.writestr(info, data)
    checksum = f'{digest(archive.read_bytes())}  {archive.name}\n'
    (out/(archive.name+'.sha256')).write_text(checksum)
    print(checksum, end='')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    parser.add_argument('--source', type=Path, default=ROOT)
    parser.add_argument('--cache', type=Path, default=Path(os.environ.get('npm_config_cache', '~/.npm')).expanduser())
    args = parser.parse_args()
    build(args.output, args.source.resolve(), args.cache.resolve())
