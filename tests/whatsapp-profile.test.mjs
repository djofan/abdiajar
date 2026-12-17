import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fixture,identity} from './api-fixture.mjs';
import {portalFixture,exampleData} from './portal-fixture.mjs';

test('Teachers and students update only their own WhatsApp contact and invalid numbers preserve saved data',async t=>{
 const f=await fixture();t.after(()=>f.DB.close());
 for(const role of ['teacher','student']){
  let r=await f.request(role,'profile','PATCH',{phone:'+62 812-3456-7890',memberId:f.owner});assert.equal(r.status,200);
  assert.equal(f.DB.db.prepare('SELECT phone FROM members WHERE email=?').get(identity[role][1]).phone,'+6281234567890');
  assert.equal(f.DB.db.prepare('SELECT phone FROM members WHERE id=?').get(f.owner).phone,'');
  r=await f.request(role,'profile','PATCH',{phone:'bukan nomor'});assert.equal(r.status,400);
  assert.equal((await f.request(role,'bootstrap')).data.user.phone,'+6281234567890');
 }
 assert.equal((await f.request('admin','profile','PATCH',{phone:'081234567890'})).status,403);
});
test('Only teacher and student navigation exposes a profile form with WhatsApp and readonly login ID',()=>{
 for(const role of ['teacher','student','admin']){
  const d=exampleData();d.user.role=role;d.user.phone='081234567890';const page=portalFixture({data:d});
  assert.equal(page.run('navItems()').some(n=>n[0]==='profil'),role!=='admin');
  if(role!=='admin'){const html=page.run('accountProfile()');assert.match(html,/Nomor WhatsApp/);assert.match(html,/081234567890/);assert.match(html,/<input[^>]*name="loginId"[^>]*readonly/);}
 }
});
