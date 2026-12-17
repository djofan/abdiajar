import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source=readFileSync(new URL('../app/legacy-entry.tsx',import.meta.url),'utf8').replace(/import .*?;\s*/,'').replace('export default function','function');
function redirect(hash='',search=''){let destination=null;const location={hash,search,replace:value=>{destination=value;}};vm.runInNewContext(source+';LegacyEntry();',{location,URLSearchParams,useEffect:callback=>callback()});return destination;}
test('Company profile anchors stay on the public page',()=>{for(const hash of ['','#tentang','#program','#visi-misi','#nilai'])assert.equal(redirect(hash),null);});
test('Existing activation, result and dashboard links retain their fragments and parameters under /admin',()=>{
 assert.equal(redirect('#aktifkan='+'a'.repeat(43)),'/admin#aktifkan='+'a'.repeat(43));
 assert.equal(redirect('#hasil/result-id','?student=raka'),'/admin?student=raka#hasil/result-id');
 assert.equal(redirect('#ringkasan'),'/admin#ringkasan');assert.equal(redirect('','?source=pwa'),'/admin?source=pwa');
});
