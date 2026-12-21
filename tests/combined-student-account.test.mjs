import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from './api-fixture.mjs';
import {handleApi} from '../server/api.mjs';

test('Add student creates one linked profile/account with ID and WhatsApp; activation enables independent login',async t=>{
 const f=await fixture();t.after(()=>f.DB.close());const id=crypto.randomUUID(),body={id,createAccount:true,name:'Nadia Rahma',grade:'6 SD',school:'SD Harapan',loginId:'nadia.rahma',phone:'0812 3456 7890'};
 const made=await f.request('admin','students','POST',body);assert.equal(made.status,200,JSON.stringify(made.data));assert.equal(made.data.loginId,'nadia.rahma');
 const member=f.DB.db.prepare('SELECT * FROM members WHERE id=?').get(made.data.memberId),student=f.DB.db.prepare('SELECT * FROM students WHERE id=?').get(id);assert.equal(member.role,'student');assert.equal(member.phone,'081234567890');assert.equal(member.contact_email,null);assert.equal(student.student_email,member.email);assert.equal(student.school,'SD Harapan');
 assert.equal(f.DB.db.prepare('SELECT count(*) AS n FROM students WHERE student_email=?').get(member.email).n,1);assert.equal(f.DB.db.prepare('SELECT * FROM auth_credentials WHERE member_id=?').get(member.id),undefined);
 const again=await f.request('admin','students','POST',body);assert.equal(again.data.memberId,member.id);
 const link=await f.request('admin','auth/issue-link','POST',{memberId:member.id});assert.equal(link.status,200);assert.equal(link.data.purpose,'activate');const u=new URL(link.data.activationUrl);assert.equal(u.pathname,'/admin');const token=u.hash.slice(10),password='Belajar bersama Nadia '+crypto.randomUUID();
 const active=await f.request(null,'auth/activate','POST',{token,password});assert.equal(active.status,200,JSON.stringify(active.data));assert.equal((await f.request(null,'auth/activate','POST',{token,password})).status,400);
 const login=await handleApi(new Request('https://abdiajar.test/api/auth/login',{method:'POST',headers:{origin:'https://abdiajar.test','content-type':'application/json'},body:JSON.stringify({loginId:'nadia.rahma',password})}),f.env);assert.equal(login.status,200);const cookie=login.headers.get('set-cookie').split(';')[0];
 const boot=await handleApi(new Request('https://abdiajar.test/api/bootstrap',{headers:{cookie}}),f.env),data=await boot.json();assert.equal(boot.status,200);assert.equal(data.students.length,1);assert.equal(data.selected.id,id);assert.equal(data.user.phone,'081234567890');
});

test('Duplicate login IDs and invalid contact data roll back both profile and account; non-admin creation is forbidden',async t=>{
 const f=await fixture();t.after(()=>f.DB.close());const body={createAccount:true,name:'Nadia Rahma',grade:'6 SD',loginId:'nadia.rahma',phone:'081234567890'};
 assert.equal((await f.request('admin','students','POST',{...body,id:crypto.randomUUID()})).status,200);
 const duplicateId=crypto.randomUUID();assert.equal((await f.request('admin','students','POST',{...body,id:duplicateId})).status,409);assert.equal(f.DB.db.prepare('SELECT id FROM students WHERE id=?').get(duplicateId),undefined);assert.equal(f.DB.db.prepare('SELECT id FROM members WHERE id=?').get('student-'+duplicateId),undefined);
 for(const extra of [{loginId:'a'},{phone:'abc'},{grade:''}]){const id=crypto.randomUUID();assert.equal((await f.request('admin','students','POST',{...body,loginId:'nadia.baru',...extra,id})).status,400);assert.equal(f.DB.db.prepare('SELECT id FROM members WHERE id=?').get('student-'+id),undefined);}
 for(const role of ['teacher','student'])assert.equal((await f.request(role,'students','POST',{...body,id:crypto.randomUUID()})).status,403);
});

test('Admin updates a linked existing student WhatsApp from student menu without changing login or credentials',async t=>{
 const f=await fixture();t.after(()=>f.DB.close());const id=crypto.randomUUID(),created=await f.request('admin','students','POST',{id,createAccount:true,name:'Nadia Rahma',grade:'6 SD',loginId:'nadia.rahma'});assert.equal(created.status,200);
 const memberId=created.data.memberId;const updated=await f.request('admin','students/'+id+'/contact','PATCH',{phone:'0812 3456 7890'});assert.equal(updated.status,200,JSON.stringify(updated.data));assert.equal(updated.data.memberId,memberId);assert.equal(updated.data.phone,'081234567890');
 assert.equal(f.DB.db.prepare('SELECT login_id FROM auth_login_ids WHERE member_id=?').get(memberId).login_id,'nadia.rahma');
 for(const role of ['teacher','student'])assert.equal((await f.request(role,'students/'+id+'/contact','PATCH',{phone:'089999999999'})).status,403);
 for(const phone of ['', 'abc'])assert.equal((await f.request('admin','students/'+id+'/contact','PATCH',{phone})).status,400);
 assert.equal(f.DB.db.prepare('SELECT phone FROM members WHERE id=?').get(memberId).phone,'081234567890');
});
