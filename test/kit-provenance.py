"""Regression: changing a bundled license in an ignored install must stop the builder."""
from pathlib import Path
import subprocess
import sys
import tempfile

root = Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory() as work:
    source = Path(work) / 'source'
    subprocess.run(['git', 'clone', '--quiet', '--local', root, source], check=True)
    subprocess.run(['npm', 'ci', '--offline', '--ignore-scripts', '--no-fund', '--no-audit'], cwd=source, check=True)
    cache = subprocess.check_output(['npm', 'config', 'get', 'cache'], cwd=source, text=True).strip()
    build = [sys.executable, root/'scripts/build-kit.py', '--source', source, '--cache', cache]
    subprocess.run([*build, Path(work)/'clean'], check=True)
    with (source/'node_modules/valibot/LICENSE.md').open('ab') as license_file:
        license_file.write(b'\n')
    rejected = Path(work)/'rejected'
    result = subprocess.run([*build, rejected], capture_output=True, text=True)
    if (result.returncode == 0 or rejected.exists() or
            'installed dependency differs: node_modules/valibot/LICENSE.md' not in result.stderr):
        raise RuntimeError(f'tamper control failed: {result.returncode} {result.stderr}')
    print('PASS: clean install accepted; modified Valibot license rejected before ZIP creation')
