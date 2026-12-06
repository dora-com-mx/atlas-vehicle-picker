"""Build twice, inspect exact archive members, then test only extracted customer assets."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import zipfile

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('output', type=Path)
out = parser.parse_args().output.resolve()
version = json.loads((root/'package.json').read_bytes())['version']
name = f'atlas-vehicle-picker-{version}'
filename = name + '.zip'
payload = {'LICENSE','README.md','THIRD-PARTY-NOTICES.txt','atlas-vehicle-picker.mjs',
           'example/index.html','example/main.mjs','example/catalog.mjs'}


def require(ok, message):
    if not ok:
        raise ValueError(message)


with tempfile.TemporaryDirectory() as tmp:
    scratch = Path(tmp)
    for dest in (out,scratch):
        subprocess.run([sys.executable, root/'scripts/build-kit.py', dest], check=True)
        subprocess.run(['sha256sum','-c',filename+'.sha256'], cwd=dest, check=True)
    require((out/filename).read_bytes() == (scratch/filename).read_bytes(), 'ZIP bytes differ')
    with zipfile.ZipFile(out/filename) as archive:
        expected = sorted(name+'/'+p for p in payload | {'manifest.json','SHA256SUMS'})
        require(archive.namelist() == expected, 'unexpected ZIP members/order')
        archive.extractall(scratch)
    kit = scratch/name
    subprocess.run(['sha256sum','-c','SHA256SUMS'], cwd=kit, check=True)
    manifest = json.loads((kit/'manifest.json').read_bytes())
    require(manifest['sourceCommit'] == subprocess.check_output(['git','rev-parse','HEAD'], cwd=root, text=True).strip(),
            'manifest source commit differs')
    hashes = {p:hashlib.sha256((kit/p).read_bytes()).hexdigest() for p in payload}
    require(manifest['version'] == version and manifest['name'] == name and manifest['files'] == hashes,
            'manifest identity or hashes differ')
    subprocess.run(['node',root/'test/kit-browser.mjs',kit], cwd=root, check=True)
