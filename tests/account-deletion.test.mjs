import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {fixture} from './api-fixture.mjs';
import {digest} from '../server/auth.mjs';

test('Admin deletes an unused account login while preserving its historical references',async t=>{
 const f=await fixture();t.after(()=>f.DB.close());
 const email='mantan.pengajar@example.test',loginId='mantan.pengajar';
 const id=await f.create('members',{name:'Mantan Pengajar',role:'teacher',email,loginId});
 const now=Date.now(),token=randomBytes(32).toString('base64url');
 f.DB.db.prepare("INSERT INTO auth_credentials(member_id,password_hash,version,updated_at) VALUES(?,'fixture-only',1,?)").run(id,now);
 f.DB.db.prepare('INSERT INTO auth_sessions(token_hash,member_id,credential_version,created_at,expires_at,last_seen_at) VALUES(?,?,1,?,?,?)').run(digest(token),id,now,now+3600000,now);
 f.DB.db.prepare("INSERT INTO auth_tokens(token_hash,member_id,purpose,credential_version,expires_at,created_by,created_at) VALUES(?,?,'reset',1,?,?,?)").run(digest('activation'),id,now+3600000,f.owner,now);
 f.DB.db.prepare("INSERT INTO audit_log(id,member_id,action,entity_id,description,created_at) VALUES('history',?,'lesson','old','Historical lesson',?)").run(id,new Date().toISOString());
 assert.equal((await f.request('teacher','members/'+id,'DELETE')).status,403);
 assert.equal((await f.request('admin','members/'+f.owner,'DELETE')).status,409);
 assert.equal((await f.request('admin','members/'+f.teacher,'DELETE')).status,409);
 assert.equal((await f.request('admin','members/'+id,'DELETE')).status,200);
 assert.equal((await f.request('admin','members/'+id,'DELETE')).status,404);
 assert.equal((await f.request('admin','members/'+id,'PATCH',{name:'Dipulihkan',role:'teacher',active:true})).status,404);
 const row=f.DB.db.prepare('SELECT name,email,active FROM members WHERE id=?').get(id);
 assert.equal(row.name,'Mantan Pengajar');assert.equal(row.active,0);assert.equal(row.email,'deleted:'+id);
 for(const table of ['auth_sessions','auth_tokens','auth_credentials','auth_login_ids'])assert.equal(f.DB.db.prepare('SELECT count(*) AS n FROM '+table+' WHERE member_id=?').get(id).n,0);
 assert.ok(f.DB.db.prepare("SELECT id FROM audit_log WHERE id='history' AND member_id=?").get(id));
 const bootstrap=(await f.request('admin','bootstrap')).data;
 assert.equal(bootstrap.members.some(m=>m.id===id),false);
 assert.equal((await f.request('admin','members','POST',{id:crypto.randomUUID(),name:'Pengajar Baru',role:'teacher',email,loginId})).status,200);
});

test('Deleting a student account keeps its student profile and learning data',async t=>{
 const f=await fixture();t.after(()=>f.DB.close());
 const email='nadia@example.test',id=await f.create('members',{name:'Nadia Rahmawati',role:'student',email,loginId:'nadia'});
 const student=f.DB.db.prepare('SELECT id FROM students WHERE student_email=?').get(email);
 assert.ok(student);
 assert.equal((await f.request('admin','members/'+id,'DELETE')).status,200);
 assert.ok(f.DB.db.prepare('SELECT id FROM students WHERE id=?').get(student.id));
 assert.equal((await f.request('admin','bootstrap')).data.members.some(m=>m.id===id),false);
});
