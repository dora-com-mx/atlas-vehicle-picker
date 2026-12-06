import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {chromium} from 'playwright-core';
import {reactFiles} from './kit-react/host.mjs';

const kit = process.argv[2];
const assets = ['/example/index.html','/example/main.mjs','/example/catalog.mjs','/atlas-vehicle-picker.mjs'];
const csp = "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'";
const row = {id:'demo-01', year:2020, make:'Example', model:'Comet', trim:'', label:'2020 Example Comet', source:'dora_catalog'};
const identity = {id:row.id, year:row.year, make:row.make, model:row.model};
const search = '/api/vehicle-catalog/search?q=Comet&limit=5';
const resolve = '/api/vehicle-catalog/vehicles/demo-01?year=2020&make=Example&model=Comet';
const received = [];
let controlCookie, foreignHits = 0;
let reactAssets = new Map();
const reactQuery = q => '/api/vehicle-catalog/search?'+new URLSearchParams({q,limit:'20'});
async function listen(handler) {
  const server = createServer(handler).listen(0,'127.0.0.1');
  await once(server,'listening');
  return server;
}
const originOf = server => `http://127.0.0.1:${server.address().port}`;
const foreign = await listen((req,res) => { foreignHits++; res.writeHead(404).end(); });
const redirect = '/api/vehicle-catalog/search?q=Redirect&limit=5';
const host = await listen((req,res) => {
  if (reactAssets.has(req.url)) {
    res.writeHead(200, {'Content-Security-Policy':csp,'Content-Type':req.url.endsWith('.html')?'text/html':'text/javascript'}).end(reactAssets.get(req.url));
  } else if ([reactQuery('Comet'),reactQuery(row.label)].includes(req.url)) {
    const query = new URL(req.url,'http://localhost').searchParams.get('q');
    res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({query,rows:[row],count:1}));
  } else if (assets.includes(req.url)) {
    if (req.url === assets[0]) controlCookie = req.headers.cookie;
    res.writeHead(200, {'Content-Security-Policy':csp,'Content-Type':req.url.endsWith('.html')?'text/html':'text/javascript'});
    res.end(readFileSync(join(kit,req.url)));
  } else if ([search,resolve,redirect].includes(req.url)) {
    received.push([req.method,req.url,req.headers.cookie,req.headers.authorization]);
    if (req.url === redirect) return res.writeHead(302,{Location:originOf(foreign)+'/trap'}).end();
    res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(req.url === search ? {query:'Comet',rows:[row],count:1} : {vehicle:row}));
  } else res.writeHead(404).end();
});
let browser;
try {
  browser = await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE});
  for (const touch of [false,true]) {
    const origin = originOf(host);
    const page = await browser.newPage({hasTouch:touch,viewport:{width:touch?390:1024,height:800}});
    const requests = [], errors = [];
    page.on('request',req=>requests.push(req.url()));
    page.on('pageerror',err=>errors.push(err.message));
    await page.addInitScript(()=>{window.violations=[];document.addEventListener('securitypolicyviolation',e=>window.violations.push(e.effectiveDirective));});
    await page.context().addCookies([{url:origin,name:'kit_cookie',value:'synthetic'}]);
    const response = await page.goto(origin+assets[0]);
    assert.equal(response.headers()['content-security-policy'],csp);
    assert.equal(controlCookie,'kit_cookie=synthetic');
    const input = page.getByRole('combobox'), option = page.getByRole('option');
    const value = () => page.locator('form').evaluate(f=>new FormData(f).get('vehicle'));
    await input.fill('Comet'); await option.waitFor(); assert.equal(await value(),null);
    if (touch) {
      await page.evaluate(()=>document.addEventListener('pointerdown',e=>window.pointer=e.pointerType,{once:true}));
      await option.tap(); assert.equal(await page.evaluate(()=>window.pointer),'touch');
    } else { await input.press('ArrowDown'); await input.press('Enter'); }
    const selected = JSON.stringify({version:1,value:identity});
    assert.equal(await value(),selected);
    await page.getByText('Inspect submission').click(); assert.equal(await page.locator('output').textContent(),selected);
    await input.press('End'); await input.press('x'); assert.equal(await value(),null);
    await input.fill(row.label); await option.waitFor(); assert.equal(await value(),null);
    await option.click(); assert.equal(await value(),selected);
    await page.getByText('Reset',{exact:true}).click(); assert.equal(await value(),null);
    assert.deepEqual(requests.slice().sort(),assets.map(p=>origin+p).sort());
    if (!touch) {
      const result = await page.evaluate(async identity=>{
        const {createDoraVehicleCatalogAdapter} = await import('/atlas-vehicle-picker.mjs');
        const adapter = createDoraVehicleCatalogAdapter();
        const found = await adapter.search('Comet',{limit:5});
        const vehicle = await adapter.resolve(identity,{});
        let error;
        try { await adapter.search('Redirect',{limit:5}); } catch (e) { error=e.code; }
        return [found.items,vehicle,error];
      },identity);
      assert.deepEqual(result,[[row],row,'search_unavailable']);
      assert.deepEqual(received,[search,resolve,redirect].map(p=>['GET',p,undefined,undefined]));
      assert.equal(foreignHits,0);
      assert.deepEqual(requests.slice(assets.length),[search,resolve,redirect].map(p=>origin+p));
    }
    assert.deepEqual(errors,[]); assert.deepEqual(await page.evaluate(()=>window.violations),[]);
    await page.close(); console.log(browser.version(),touch?'touch 390':'keyboard 1024 + catalog transport','passed');
  }
  for (const version of ['18.3.1','19.3.0']) {
    reactAssets = await reactFiles(kit,version);
    const page = await browser.newPage();
    const errors = [], origin = originOf(host);
    page.on('pageerror',err=>errors.push(err.message));
    await page.addInitScript(()=>{window.violations=[];document.addEventListener('securitypolicyviolation',e=>window.violations.push(e.effectiveDirective));});
    const response = await page.goto(origin+'/react.html');
    assert.equal(response.headers()['content-security-policy'],csp);
    const input = page.getByRole('combobox'), option = page.getByRole('option');
    await input.waitFor();
    assert.equal(await page.locator('dora-vehicle-picker').count(),1);
    const state = () => page.locator('form').evaluate(f=>[f.checkValidity(),new FormData(f).getAll('vehicle')]);
    const empty = [false,[]], selected = JSON.stringify({version:1,value:identity});
    assert.deepEqual(await state(),empty,`React ${version}: empty required form must be invalid`);
    await input.fill('Comet'); await option.waitFor();
    assert.deepEqual(await state(),empty);
    await input.press('ArrowDown'); await input.press('Enter');
    assert.deepEqual(await state(),[true,[selected]]);
    await page.getByText('Inspect submission').click();
    assert.equal(await page.locator('output').textContent(),selected);
    await input.fill('Other'); assert.deepEqual(await state(),empty);
    await input.fill(row.label); await option.waitFor(); assert.deepEqual(await state(),empty);
    await option.click(); assert.deepEqual(await state(),[true,[selected]]);
    await page.getByText('Reset',{exact:true}).click(); assert.deepEqual(await state(),empty);
    assert.deepEqual(errors,[]); assert.deepEqual(await page.evaluate(()=>window.violations),[]);
    await page.close(); console.log(browser.version(),`React ${version} extracted README passed`);
  }
} finally { await browser?.close(); host.close(); foreign.close(); }
