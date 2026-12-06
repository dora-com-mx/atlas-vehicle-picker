import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import {createHash} from 'node:crypto';
import names from './named-exports.json' with {type:'json'};
import declarations from './declarations.json' with {type:'json'};
const root=new URL('./node_modules/@dora-com-mx/vehicle-picker/',import.meta.url);
const local=new URL('./node_modules/',import.meta.url).href;
registerHooks({resolve(spec,ctx,next){
  const result=next(spec,ctx);
  if(result.url.startsWith('file:') && !result.url.startsWith(local))
    throw Object.assign(new Error('Outside consumer: '+spec),{code:'ERR_MODULE_NOT_FOUND'});
  return result;
}});
const manifest=JSON.parse(readFileSync(new URL('package.json',root)));
assert.deepEqual(Object.keys(manifest.exports).sort(),Object.keys(names).map(k=>'./'+k).sort());
for(const [sub,expected] of Object.entries(names)) {
  if(sub==='react' && process.argv.includes('--no-react')) {
    await assert.rejects(import('react'),{code:'ERR_MODULE_NOT_FOUND'}); continue;
  }
  assert.deepEqual(Object.keys(await import(manifest.name+'/'+sub)),expected);
}
for(const [path,digest] of Object.entries(declarations)) {
  assert.equal(createHash('sha256').update(readFileSync(new URL(path,root))).digest('hex'),digest,path);
}
console.log('Packed named exports and declaration baseline passed');
