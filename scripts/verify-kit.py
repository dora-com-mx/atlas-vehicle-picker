"""Build twice, inspect exact archive members, then test only extracted customer assets."""
import argparse
import hashlib
import json
import re
import shutil
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import zipfile

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('output', type=Path)
mode = parser.add_mutually_exclusive_group(required=True)
mode.add_argument('--approved-sha256', help='ZIP digest supplied by the independent approver')
mode.add_argument('--candidate-only', action='store_true', help='reproduce bytes without claiming approval')
args = parser.parse_args()
if args.approved_sha256 is not None and not re.fullmatch('[0-9a-fA-F]{64}', args.approved_sha256):
    parser.error('expected a 64-digit hexadecimal SHA-256')
out = args.output.resolve()
commit = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=root, text=True).strip()
def blob(path):
    return subprocess.check_output(['git', 'show', f'{commit}:{path}'], cwd=root)
version = json.loads(blob('package.json'))['version']
name = f'vehicle-picker-{version}'
filename = name + '.zip'
payload = {'LICENSE','README.md','THIRD-PARTY-NOTICES.txt','vehicle-picker.mjs','atlas-vehicle-picker.mjs',
           'example/index.html','example/main.mjs','example/catalog.mjs'}


def require(ok, message):
    if not ok:
        raise ValueError(message)


with tempfile.TemporaryDirectory() as tmp:
    scratch = Path(tmp)
    archives = []
    env = {k:v for k,v in os.environ.items() if k not in ('NODE_PATH', 'NODE_OPTIONS', 'ESBUILD_BINARY_PATH')}
    for i in (1, 2):
        source = scratch / f'source-{i}'
        dest = scratch / f'artifact-{i}'
        subprocess.run(['git', 'clone', '-q', '--local', '--no-checkout', root, source], check=True)
        subprocess.run(['git', 'checkout', '-q', '--detach', commit], cwd=source, check=True)
        subprocess.run(['npm', 'ci', '--offline', '--ignore-scripts', '--no-audit', '--no-fund'],
                       cwd=source, env=env, check=True)
        cache = subprocess.check_output(['npm', 'config', 'get', 'cache'], cwd=source, env=env, text=True).strip()
        subprocess.run([sys.executable, root/'scripts/build-kit.py', dest, '--source', source, '--cache', cache],
                       env=env, check=True)
        subprocess.run(['sha256sum','-c',filename+'.sha256'], cwd=dest, check=True)
        archives.append(dest/filename)
    data = archives[0].read_bytes()
    require(data == archives[1].read_bytes(), 'ZIP bytes differ')
    digest = hashlib.sha256(data).hexdigest()
    if args.approved_sha256 is not None:
        require(digest == args.approved_sha256.lower(), 'external approved ZIP digest differs')
    with zipfile.ZipFile(archives[0]) as archive:
        expected = sorted(name+'/'+p for p in payload | {'manifest.json','SHA256SUMS'})
        require(archive.namelist() == expected, 'unexpected ZIP members/order')
        archive.extractall(scratch)
    kit = scratch/name
    subprocess.run(['sha256sum','-c','SHA256SUMS'], cwd=kit, check=True)
    manifest = json.loads((kit/'manifest.json').read_bytes())
    require(manifest['sourceCommit'] == commit,
            'manifest source commit differs')
    require(manifest['lockSHA256'] == hashlib.sha256(blob('package-lock.json')).hexdigest(),
            'manifest lock differs')
    hashes = {p:hashlib.sha256((kit/p).read_bytes()).hexdigest() for p in payload}
    require(hashes['vehicle-picker.mjs'] == hashes['atlas-vehicle-picker.mjs'], 'legacy bundle differs')
    require(manifest['version'] == version and manifest['name'] == name and manifest['files'] == hashes,
            'manifest identity or hashes differ')
    subprocess.run(['node',source/'test/kit-browser.mjs',kit], cwd=source, env=env, check=True)
    out.mkdir(parents=True, exist_ok=True)
    for artifact in (archives[0], archives[0].with_suffix('.zip.sha256')):
        shutil.copyfile(artifact, out/artifact.name)
    label = 'external digest matched' if args.approved_sha256 else 'candidate only; NOT approved'
    print(f'{label}: {digest}  {filename} (commit {commit})')
