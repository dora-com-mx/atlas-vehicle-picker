"""Clean local builds and packed consumers. Set BROWSER_EXECUTABLE for browser gates."""
from pathlib import Path
import argparse, base64, hashlib, json, os, shutil, subprocess, tarfile, tempfile

parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
parser.add_argument('--browser', action='store_true', help='run packed browser gates')
options = parser.parse_args()
root = Path(__file__).resolve().parents[1]
work = Path(tempfile.mkdtemp(prefix='vehicle-picker-verify-'))
print('Evidence:', work, flush=True)
os.environ.update(npm_config_audit='false', npm_config_fund='false', npm_config_userconfig=os.devnull)
def run(cwd, *args):
    print(cwd, *args, flush=True)
    subprocess.run(args,cwd=cwd,check=True)

def require(condition, message):
    if not condition:
        raise ValueError(message)


def install_locked(dest, host, artifact, manifest):
    template = root/'audit/consumer-locks'/host/'package-lock.json'
    lock = json.loads(template.read_bytes())
    packages = lock['packages']
    sdk = packages['node_modules/@dora-com-mx/vehicle-picker']
    require(sdk['resolved'] == 'file:picker.tgz', 'consumer SDK must use the local pack')
    with tarfile.open(artifact) as packed:
        candidate = json.load(packed.extractfile('package/package.json'))
    for key in ('version', 'dependencies', 'optionalDependencies', 'peerDependencies', 'peerDependenciesMeta'):
        require(sdk.get(key) == candidate.get(key), f'{host}: stale locked SDK {key}')
    for key in ('name', 'dependencies', 'devDependencies'):
        require(packages[''][key] == manifest[key], f'{host}: lock mismatch: {key}')
    for path, entry in packages.items():
        if path and entry is not sdk:
            require(entry.get('resolved', '').startswith('https://registry.npmjs.org/') and
                    entry.get('integrity', '').startswith('sha512-'), f'unpinned dependency: {path}')
    # Only the SDK under test is variable. Never resolve registry dependencies here.
    sdk['integrity'] = 'sha512-' + base64.b64encode(hashlib.sha512(artifact.read_bytes()).digest()).decode()
    lockpath = dest/'package-lock.json'
    frozen = json.dumps(lock, indent=2) + '\n'
    lockpath.write_text(frozen)
    run(dest, 'npm', 'ci')
    require(lockpath.read_bytes() == frozen.encode(), f'{host}: npm changed frozen lock')


def copy(src,dest):
    shutil.copytree(src,dest,ignore=shutil.ignore_patterns('node_modules','dist','verification','.git','*.tgz','app.js'))

artifacts=[]
for i in range(2):
    build=work/f'build-{i}'; copy(root,build)
    run(build,'npm','ci'); run(build,'npm','run','typecheck'); run(build,'npm','run','build')
    shutil.rmtree(build/'dist'); run(build,'npm','test'); shutil.rmtree(build/'dist')
    run(build,'npm','pack'); artifact,=build.glob('*.tgz'); artifacts.append(artifact)
    with tarfile.open(artifact) as t:
        names=sorted(m.name for m in t if m.isfile())
        expected=sorted('package/'+p for p in (root/'audit/pack-allowlist.txt').read_text().splitlines())
        require(names==expected and len(t.getmembers())==len(expected), 'archive differs from pack allowlist')
require(artifacts[0].read_bytes()==artifacts[1].read_bytes(), 'clean packs differ')
print('SHA256:',hashlib.sha256(artifacts[0].read_bytes()).hexdigest(),flush=True)
for host,version in [('plain',None),('react','18.3.1'),('react','19.3.0')]:
    dest=work/(host+(version or '')); copy(root/'examples'/host,dest)
    shutil.copy(artifacts[0],dest/'picker.tgz'); manifest=dest/'package.json'; m=json.loads(manifest.read_text())
    m['devDependencies']['playwright-core']='1.64.1'
    if version:
        m['dependencies'].update({'react':version,'react-dom':version})
        m['devDependencies'].update({'@types/react':'19.3.0' if version.startswith('19') else '18.3.31','typescript':'5.9.3'})
    manifest.write_text(json.dumps(m)); install_locked(dest, dest.name, dest/'picker.tgz', m); run(dest,'npm','run','build','--','--metafile=inputs.json')
    inputs = json.loads((dest/'inputs.json').read_text())['inputs']
    require(isinstance(inputs, dict) and 'main.mjs' in inputs, 'missing bundle input evidence')
    for path in inputs:
        require((dest/path).resolve(strict=True).is_relative_to(dest), f'input outside consumer: {path}')
        if not version:
            require(not {'react', 'react-dom'}.intersection(Path(path).parts), f'React input in plain host: {path}')
    for f in ['packed.mjs','browser.mjs','named-exports.json','declarations.json','contracts.mts']:
        shutil.copy(root/'test'/f,dest/f)
    run(dest,'node','packed.mjs',*([] if version else ['--no-react']))
    if version:
        run(dest,'./node_modules/.bin/tsc','--strict','--exactOptionalPropertyTypes','--noEmit','--target','ES2022','--module','NodeNext','contracts.mts')
        (dest/'test').mkdir(); (dest/'examples').mkdir(); shutil.copy(root/'test/picker.test.mjs',dest/'test'); shutil.copy(dest/'catalog.mjs',dest/'examples'); shutil.copy(dest/'node_modules/@dora-com-mx/vehicle-picker/package.json',dest/'sdk.json')
        test=dest/'test/picker.test.mjs'; test.write_text(test.read_text().replace("'../package.json'","'../sdk.json'")); run(dest,'node','--test','test/picker.test.mjs')
    if options.browser:
        run(dest,'node','browser.mjs',*(['--react'] if version else []))
        if not version:
            shutil.copy(root/'test/catalog-origin.mjs', dest/'catalog-origin.mjs')
            run(dest,'node','catalog-origin.mjs')
    else: print('Browser NOT RUN (pass --browser)',flush=True)
