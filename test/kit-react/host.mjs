import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build} from 'esbuild';

// Only the existing host runtime is built here. Serve the customer's README
// examples verbatim, importing the extracted picker in the browser, not esbuild.
export async function reactFiles(kit, version) {
  const files = new Map();
  const readme = readFileSync(join(kit, 'README.md'), 'utf8');
  for (const [, name, code] of readme.matchAll(/^`(react\.html|react-main\.mjs|register-picker\.mjs|host-react\.mjs)`\n```(?:html|js)\n([\s\S]*?)^```$/gm)) {
    assert.ok(!files.has('/'+name), `Duplicate README example: ${name}`);
    files.set('/'+name, code);
  }
  assert.equal(files.size, 4, 'Expected four executable code blocks in extracted README');
  const hostEntry = files.get('/host-react.mjs');
  files.delete('/host-react.mjs');
  const cwd = mkdtempSync(join(tmpdir(), 'kit-react-host-'));
  try {
    const lock = JSON.parse(readFileSync(new URL(`../../audit/consumer-locks/react${version}/package-lock.json`, import.meta.url)));
    const dependencies = {react:version, 'react-dom':version};
    const packages = {'':{dependencies}};
    function include(name) {
      const key = 'node_modules/'+name;
      if (packages[key]) return;
      packages[key] = lock.packages[key];
      for (const dep of Object.keys(packages[key].dependencies ?? {})) include(dep);
    }
    for (const name of Object.keys(dependencies)) include(name);
    writeFileSync(join(cwd,'package.json'), JSON.stringify({private:true,dependencies}));
    writeFileSync(join(cwd,'package-lock.json'), JSON.stringify({lockfileVersion:3,packages}));
    execFileSync('npm',['ci','--ignore-scripts','--no-audit','--no-fund'],{cwd,stdio:'inherit'});
    const {outputFiles} = await build({stdin:{contents:hostEntry,resolveDir:cwd},bundle:true,format:'esm',platform:'browser',define:{'process.env.NODE_ENV':'"production"'},write:false});
    files.set('/assets/host-react.mjs',outputFiles[0].text);
    return files;
  } finally { rmSync(cwd,{recursive:true,force:true}); }
}
