import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from './api-fixture.mjs';
import {LocalD1} from './db-fixture.mjs';
import {readFileSync} from 'node:fs';

test('Creating a student account without email creates its own profile atomically and allows completing it',async t=>{
 const f=await fixture();t.after(()=>f.DB.close());const id=crypto.randomUUID();
 let r=await f.request('admin','members','POST',{id,name:'Laila Nuraini',loginId:'laila.nuraini',role:'student'});assert.equal(r.status,200);
 let d=(await f.request('admin','bootstrap')).data,m=d.members.find(m=>m.id===id),s=d.students.find(s=>s.student_email===m.accountKey);
 assert.equal(s.name,'Laila Nuraini');assert.equal(s.grade,'Belum diisi');
 r=await f.request('admin','students','POST',{name:'Laila Nuraini',grade:'6 SD',school:'SD Harapan',studentEmail:m.accountKey});assert.equal(r.status,200);assert.equal(r.data.id,s.id);
 d=(await f.request('admin','bootstrap')).data;assert.equal(d.students.filter(s=>s.student_email===m.accountKey).length,1);assert.equal(d.students.find(x=>x.id===s.id).grade,'6 SD');
 r=await f.request('admin','members','POST',{id:crypto.randomUUID(),name:'Laila Kedua',loginId:'laila.nuraini',role:'student'});assert.equal(r.status,409);
 assert.equal(f.DB.db.prepare("SELECT count(*) AS n FROM students WHERE name='Laila Kedua'").get().n,0);
});
test('Changing an account to student creates one profile and repeated edits preserve it',async t=>{
 const f=await fixture();t.after(()=>f.DB.close());const id=await f.create('members',{name:'Fajar Hidayat',loginId:'fajar.hidayat',role:'teacher'});
 for(let i=0;i<2;i++)assert.equal((await f.request('admin','members/'+id,'PATCH',{name:'Fajar Hidayat',role:'student',active:true})).status,200);
 assert.equal(f.DB.db.prepare("SELECT count(*) AS n FROM students WHERE name='Fajar Hidayat'").get().n,1);
});
test('Migration creates missing student profiles and preserves linked profiles without duplication',t=>{
 const DB=new LocalD1({before:'0012'});t.after(()=>DB.close());DB.db.exec("INSERT INTO members(id,email,name,role,created_at) VALUES('andi','andi@contoh.test','Andi','student','2026-12-17'),('raka','raka@contoh.test','Raka','student','2026-12-17'); INSERT INTO students(id,name,grade,student_email,created_at) VALUES('existing-raka','Raka','6 SD','raka@contoh.test','2026-12-17')");
 const sql=readFileSync(new URL('../drizzle/0012_student_account_profiles.sql',import.meta.url),'utf8');DB.db.exec(sql);DB.db.exec(sql);
 assert.equal(DB.db.prepare('SELECT count(*) AS n FROM students').get().n,2);assert.equal(DB.db.prepare("SELECT grade FROM students WHERE id='existing-raka'").get().grade,'6 SD');assert.equal(DB.db.prepare("SELECT name FROM students WHERE id='account-andi'").get().name,'Andi');
});
