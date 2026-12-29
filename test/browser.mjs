import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {build} from 'esbuild';

async function verifyPendingEdit(picker, input, identity) {
 const results = {};
 for (const action of ['enable','reconnect','replace']) {
  const finishProbe = await picker.evaluateHandle(async (el, identity) => {
   const catalog = el.adapter;
   let calls = 0, cleared = 0, finish;
   const onClear = () => cleared++;
   el.addEventListener('vehicle-cleared', onClear);
   el.adapter = {...catalog, resolve(...args) {
    if (++calls === 1) return new Promise(resolve => { finish = resolve; });
    return catalog.resolve(...args);
   }};
   const pending = el.hydrate(identity);
   await el.updateComplete;
   return async () => {
    finish(await catalog.resolve(identity, {}));
    await pending;
    await el.updateComplete;
    const result = {calls, cleared, submitted:new FormData(el.form).get('vehicle')};
    el.removeEventListener('vehicle-cleared', onClear);
    el.clear();
    el.adapter = catalog;
    return result;
   };
  }, identity);
  await input.fill('Z');
  assert.equal(await picker.evaluate(el => new FormData(el.form).get('vehicle')), null);
  await picker.evaluate(async (el, action) => {
   if (action === 'enable') {
    el.disabled = true;
    await el.updateComplete;
    el.disabled = false;
   } else if (action === 'reconnect') {
    const parent = el.parentNode;
    el.remove();
    parent.append(el);
   } else el.adapter = {...el.adapter};
   await el.updateComplete;
  }, action);
  results[action] = await finishProbe.evaluate(finish => finish());
  await finishProbe.dispose();
 }
 const empty = {calls:1, cleared:0, submitted:null};
 assert.deepEqual(results, {enable:empty, reconnect:empty, replace:empty});
}

// A separate loopback origin allows real fetch without changing the interactive host CSP.
async function verifyCatalogTransport(browser) {
 const {outputFiles} = await build({entryPoints:['transport-probe.mjs'], bundle:true, write:false, format:'esm'});
 const row = {id:'demo-01', year:2020, make:'Example', model:'Comet', trim:'', label:'2020 Example Comet', source:'dora_catalog'};
 const prefix = '/api/vehicle-catalog';
 const search = `${prefix}/search?q=Comet&limit=5`;
 const resolve = `${prefix}/vehicles/demo-01?year=2020&make=Example&model=Comet`;
 const received = [];
 let controlCookieSeen = false;
 const fixture = createServer((req,res) => {
  if (req.url === '/') {
   controlCookieSeen = req.headers.cookie === 'picker_probe=synthetic';
   res.writeHead(200, {'Content-Type':'text/html', 'Content-Security-Policy':"default-src 'none'; script-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'"});
   res.end('<script type="module" src="/probe.js"></script>');
  } else if (req.url === '/probe.js') {
   res.writeHead(200, {'Content-Type':'text/javascript'}).end(outputFiles[0].contents);
  } else if (req.url.startsWith(prefix + '/')) {
   received.push([req.method, req.url, Object.hasOwn(req.headers,'cookie'), Object.hasOwn(req.headers,'authorization')]);
   if (req.url !== search && req.url !== resolve) return res.writeHead(404).end();
   res.writeHead(200, {'Content-Type':'application/json'}).end(JSON.stringify(req.url === search ? {query:'Comet',count:1,rows:[row]} : {vehicle:row}));
  } else res.writeHead(404).end();
 });
 fixture.listen(0,'127.0.0.1');
 await once(fixture,'listening');
 try {
  const origin = `http://127.0.0.1:${fixture.address().port}`;
  const page = await browser.newPage();
  try {
   await page.context().addCookies([{url:origin+'/', name:'picker_probe', value:'synthetic'}]);
   await page.goto(origin);
   assert.equal(controlCookieSeen,true,'same-origin navigation must carry the synthetic cookie');
   assert.deepEqual(await page.evaluate(() => window.probeCatalog()),row);
   assert.deepEqual(await page.evaluate(() => window.probeSharedTeardown()),
     [true,false,null,'demo-1','demo-1','demo-1'], 'teardown cancels only its own hydration');
   const {selected, ...replacement} = await page.evaluate(() => window.probeReplacementHydration());
   const blank = {vehicle_catalog_id:'',vehicle_year:'',vehicle_make:'',vehicle_model:'',vehicle_trim:''};
   assert.deepEqual(selected, {vehicle_catalog_id:'demo-a',vehicle_year:'2020',vehicle_make:'Example',
     vehicle_model:'Comet',vehicle_trim:'Sport',vehicle:JSON.stringify({version:1,value:{id:'demo-a',year:2020,make:'Example',model:'Comet'}})});
   assert.deepEqual(replacement, {pending:blank,rejected:blank,result:null,error:'search_unavailable',valid:false},
     'replacement must invalidate submitted identity synchronously and keep it clear after rejection');
   console.log(browser.version(),'packed legacy replacement hydration: pending and rejected FormData passed');
   assert.deepEqual(received,[['GET',search,false,false],['GET',resolve,false,false]]);
   console.log(browser.version(),'packed catalog search + resolve: server received both GETs without Cookie or Authorization');
  } finally { await page.close(); }
 } finally { await new Promise(resolve => fixture.close(resolve)); }
}

const server=spawn(process.execPath,['serve.mjs'],{env:{...process.env,PORT:'0'},stdio:['ignore','pipe','inherit']});
let browser;
try {
 const [line]=await once(server.stdout,'data'); const origin=line.toString().trim();
 browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE});
 if (!process.argv.includes('--react')) await verifyCatalogTransport(browser);
 for(const touch of [false,true]) {
  const page=await browser.newPage({hasTouch:touch,viewport:{width:touch?390:1024,height:800}});
  const errors=[],requests=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{window.violations=[];document.addEventListener('securitypolicyviolation',e=>window.violations.push(e.effectiveDirective));});
  await page.route('**/*',async route=>{
   const req=route.request(), h=await req.allHeaders();
   requests.push([req.method(),req.url(),Object.hasOwn(h,'authorization')]);
   if(![origin+'/',origin+'/app.js'].includes(req.url())||h.authorization) await route.abort(); else await route.continue();
  });
  const response=await page.goto(origin);
  assert.equal(response.headers()['content-security-policy'],"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'none'; base-uri 'none'; form-action 'none'");
  const picker=page.locator('dora-vehicle-picker'),input=page.getByRole('combobox'),option=page.getByRole('option');
  await input.waitFor(); const state=()=>picker.evaluate(el=>[new FormData(el.form).get('vehicle'),el.checkValidity()]);
  const identity={id:'demo-01',year:2020,make:'Example',model:'Comet'};
  assert.deepEqual(await state(),[null,false]);
  await input.fill('Comet'); await option.waitFor(); assert.deepEqual(await state(),[null,false]);
  if(touch){await page.evaluate(()=>document.addEventListener('pointerdown',e=>window.pointer=e.pointerType,{once:true}));await option.tap();assert.equal(await page.evaluate(()=>window.pointer),'touch');}
  else {await input.press('ArrowDown');await input.press('Enter');}
  const selected=JSON.stringify({version:1,value:identity});
  assert.deepEqual(await state(),[selected,true]);
  await page.getByText('Inspect submission').click();assert.equal(await page.locator('#submitted').textContent(),selected);
  if(process.argv.includes('--react'))assert.equal(await page.locator('#selected').textContent(),identity.id);
  await input.press('End');await input.press('x');assert.deepEqual(await state(),[null,false]);
  if(process.argv.includes('--react'))assert.equal(await page.locator('#selected').textContent(),'');
  await input.fill('2020 Example Comet');await option.waitFor();assert.deepEqual(await state(),[null,false]);
  await option.click();assert.deepEqual(await state(),[selected,true]);
  await picker.evaluate(el=>{el.disabled=true;});assert.deepEqual(await state(),[null,true]);
  await picker.evaluate(el=>{el.disabled=false;});assert.deepEqual(await state(),[null,false]);
  await input.fill('Comet');await option.click();assert.deepEqual(await state(),[selected,true]);
  await page.getByText('Reset',{exact:true}).click();assert.deepEqual(await state(),[null,false]);
  if (!touch && !process.argv.includes('--react')) await verifyPendingEdit(picker, input, identity);
  assert.deepEqual(errors,[]);assert.deepEqual(await page.evaluate(()=>window.violations),[]);
  assert.deepEqual(requests,[['GET',origin+'/',false],['GET',origin+'/app.js',false]]);
  console.log(browser.version(),touch?'touch 390':'keyboard 1024','form lifecycle, mouse reselection, CSP and credential-free requests passed');await page.close();
 }
} finally {try {await browser?.close();} finally {server.kill();}}
