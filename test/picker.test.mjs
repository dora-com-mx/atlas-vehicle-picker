import test from 'node:test';
import assert from 'node:assert/strict';
import {createVehiclePickerStateMachine as machine, SDK_VERSION} from '@dora-com-mx/vehicle-picker/core';
import {createDoraVehicleCatalogAdapter} from '@dora-com-mx/vehicle-picker/adapters/dora';
import {catalog, vehicle} from '../examples/catalog.mjs';
import manifest from '../package.json' with {type:'json'};

test('all six public entrypoints load; SDK version matches package', async () => {
  for (const sub of ['core','schemas','adapters/dora','element','react','compat/web']) {
    assert.ok(Object.keys(await import(`${manifest.name}/${sub}`)).length);
  }
  assert.equal(SDK_VERSION, manifest.version);
});
test('only an explicit selection establishes identity; retyping cannot restore it', async () => {
  const p = machine(), t = p.beginSearch('Comet', {limit:5});
  assert.equal(p.receiveSearch(t, await catalog.search(t.query, t)), true);
  assert.equal(p.snapshot().selection, undefined);
  assert.equal(p.selectById(vehicle.id), true);
  assert.equal(p.snapshot().selection.id, vehicle.id);
  assert.equal(p.snapshot().selection.trim, '');
  p.setQuery(vehicle.label);
  assert.equal(p.snapshot().selection, undefined);
  assert.equal(p.selectById(vehicle.id), false);
});
test('stale search ignored; duplicate IDs fail closed', async () => {
  const p = machine(), old = p.beginSearch('old',{limit:5}), t = p.beginSearch('Comet',{limit:5});
  assert.equal(p.receiveSearch(old, await catalog.search('old',old)), false);
  assert.equal(p.snapshot().status, 'searching');
  assert.equal(p.receiveSearch(t,{query:t.query,limit:t.limit,items:[vehicle,vehicle],bounded:false}),false);
  assert.equal(p.snapshot().error.code,'invalid_response');
  assert.equal(p.snapshot().selection,undefined);
});
test('transport omits credentials and rejects malformed JSON envelopes', async () => {
  let request;
  const adapter = createDoraVehicleCatalogAdapter({fetch: async (url, init) => {
    request = init;
    return Response.json({unexpected:true});
  }});
  await assert.rejects(adapter.search('Comet',{limit:5}), {code:'invalid_response'});
  assert.equal(request.credentials,'omit');
  assert.equal(new Headers(request.headers).has('authorization'),false);
});
test('catalog rejects non-path configuration before transport', () => {
  for (const basePath of ['//foreign.invalid/catalog', '/catalog?unexpected', '/catalog#fragment', '/catalog\\sub', '/catalog\nsub']) {
    assert.throws(() => createDoraVehicleCatalogAdapter({basePath}), {code:'invalid_configuration'});
  }
});
test('search and resolve pin transport to same-origin without following redirects', async () => {
  const calls = [];
  const adapter = createDoraVehicleCatalogAdapter({basePath:'/partner/catalog/', fetch: async (url, init) => {
    calls.push({url, init});
    throw new TypeError('network error');
  }});
  await assert.rejects(adapter.search('Comet', {limit:1}), {code:'search_unavailable'});
  await assert.rejects(adapter.resolve(vehicle, {}), {code:'search_unavailable'});
  assert.equal(calls.length, 2);
  for (const {url, init} of calls) {
    assert.ok(new URL(url, 'https://partner.invalid').pathname.startsWith('/partner/catalog/'));
    assert.equal(init.mode, 'same-origin');
    assert.equal(init.redirect, 'error');
    assert.equal(init.credentials, 'omit');
  }
});
for (const id of ['.', '..']) {
  const row = {...vehicle, id, source:'dora_catalog'};
  test(`dot-segment ${id} is not a selectable catalog row`, async () => {
    const adapter = createDoraVehicleCatalogAdapter({fetch: async () =>
      Response.json({query:'Comet', count:1, rows:[row]})});
    await assert.rejects(adapter.search('Comet', {limit:1}), {code:'invalid_response', retryable:false});
  });
  test(`dot-segment ${id} is rejected before resolve transport`, async () => {
    let calls = 0;
    const adapter = createDoraVehicleCatalogAdapter({fetch: async () => {
      calls++;
      return Response.json(row);
    }});
    await assert.rejects(adapter.resolve(row, {}), {code:'invalid_query', retryable:false});
    assert.equal(calls, 0);
  });
}
test('dot-segment control: a dotted catalog ID round-trips from search through the resolve URL', async () => {
  const row = {...vehicle, id:'model..v2', source:'dora_catalog'};
  const paths = [];
  const adapter = createDoraVehicleCatalogAdapter({basePath:'/partner/catalog', fetch: async url => {
    const {pathname} = new URL(url, 'https://partner.invalid');
    paths.push(pathname);
    return Response.json(pathname.endsWith('/search') ? {query:'Comet', count:1, rows:[row]} : row);
  }});
  const {items} = await adapter.search('Comet', {limit:1});
  assert.deepEqual(await adapter.resolve(items[0], {}), row);
  assert.deepEqual(paths, ['/partner/catalog/search', '/partner/catalog/vehicles/model..v2']);
});
for (const wrapped of [false, true]) {
  test(`Dora search enforces the requested row limit (${wrapped ? 'platform' : 'flat'})`, async () => {
    const rows = ['one','two'].map(id => ({...vehicle, id, source:'dora_catalog'}));
    const data = {query:'Comet', count:rows.length, rows};
    const adapter = createDoraVehicleCatalogAdapter({fetch: async () =>
      Response.json(wrapped ? {ok:true, data, warnings:[]} : data)});
    await assert.rejects(adapter.search('Comet',{limit:1}), {code:'invalid_response', retryable:false});
    const result = await adapter.search('Comet',{limit:2});
    assert.deepEqual(result.items.map(item => item.id), ['one','two']);
    assert.equal(result.bounded,true);
  });
}
