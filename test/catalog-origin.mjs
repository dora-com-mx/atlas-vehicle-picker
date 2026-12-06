// Run after npm run build with the browser verifier's esbuild and playwright-core.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';
import test from 'node:test';
const require = createRequire(import.meta.url);
const {chromium} = require('playwright-core');
const {build} = require('esbuild');

async function listen(t, handler) {
  const server = createServer(handler);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  return `http://127.0.0.1:${server.address().port}`;
}

test('native browser fetch never contacts the second origin', async t => {
  let secondRequests = 0;
  const second = await listen(t, (_, res) => { secondRequests++; res.writeHead(204).end(); });
  const firstRequests = [];
  const first = await listen(t, (req, res) => {
    if (req.url.startsWith('/catalog/')) {
      firstRequests.push(req.url);
      res.writeHead(302, {Location: `${second}/unused`}).end();
    } else res.writeHead(200, {'Content-Type':'text/html'}).end('<link rel="icon" href="data:,">');
  });
  const entry = fileURLToPath(import.meta.resolve('@dora-com-mx/vehicle-picker/adapters/dora'));
  const {outputFiles} = await build({entryPoints:[entry], bundle:true, write:false, format:'iife', globalName:'catalogSdk'});
  const browser = await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE});
  try {
    const page = await browser.newPage();
    await page.goto(first);
    await page.addScriptTag({content:outputFiles[0].text});
    const errors = await page.evaluate(async second => {
      const base = document.createElement('base');
      base.href = second;
      document.head.append(base);
      const create = window.catalogSdk.createDoraVehicleCatalogAdapter;
      const errors = [];
      try { create({basePath:'//'+new URL(second).host}); } catch (e) { errors.push(e.code); }
      const adapter = create({basePath:'/catalog'});
      try { await adapter.search('Comet', {limit:1}); } catch (e) { errors.push(e.code); }
      try { await adapter.resolve({id:'demo', year:2020, make:'Example', model:'Comet'}, {}); } catch (e) { errors.push(e.code); }
      return errors;
    }, second);
    assert.deepEqual(errors, ['invalid_configuration', 'search_unavailable', 'search_unavailable']);
    assert.deepEqual(firstRequests, ['/catalog/search?q=Comet&limit=1','/catalog/vehicles/demo?year=2020&make=Example&model=Comet']);
    assert.equal(secondRequests, 0);
  } finally { await browser.close(); }
});
