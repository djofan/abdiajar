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
 assert.equal((await f.request('admin','profile','PATCH',{phone:'081234567890'})).status,200);
});
test('All roles can update their own contact details and profile photo without changing login ID',async t=>{
 const f=await fixture();t.after(()=>f.DB.close());
 const avatar='data:image/jpeg;base64,'+Buffer.from([0xff,0xd8,0xff,...Array(120).fill(0),0xff,0xd9]).toString('base64');
 for(const role of ['admin','teacher','student']){
  const before=(await f.request(role,'bootstrap')).data.user;
  const update=await f.request(role,'profile','PATCH',{name:'Nama Baru',phone:'081234567890',email:`${role}@example.com`,avatar});
  assert.equal(update.status,200,JSON.stringify(update.data));
  const after=(await f.request(role,'bootstrap')).data.user;
  assert.equal(after.loginId,before.loginId);
  assert.equal(after.name,'Nama Baru');assert.equal(after.phone,'081234567890');assert.equal(after.email,`${role}@example.com`);assert.equal(after.avatar,avatar);
 }
 assert.equal((await f.request('student','profile','PATCH',{avatar:'data:image/svg+xml;base64,PHN2Zz4='})).status,400);
});
test('Every role has a profile form with contact details and readonly login ID',()=>{
 for(const role of ['teacher','student','admin']){
  const d=exampleData();d.user.role=role;d.user.phone='081234567890';const page=portalFixture({data:d});
  assert.equal(page.run('navItems()').some(n=>n[0]==='profil'),role!=='admin');
  const html=page.run('accountProfile()');assert.match(html,/Nomor WhatsApp/);assert.match(html,/081234567890/);assert.match(html,/Email kontak/);assert.match(html,/Foto profil/);assert.match(html,/Ganti password/);assert.match(html,/<input[^>]*name="loginId"[^>]*readonly/);
 }
});
test('Profile header hides the student picker',()=>{
 const d=exampleData();d.user.role='admin';
 const page=portalFixture({data:d,hash:'#profil'});
 const html=page.run('shell(accountProfile())');
 assert.doesNotMatch(html,/id="student-select"/);
 assert.match(html,/name="phone"/);
 assert.match(html,/name="email"/);
});
