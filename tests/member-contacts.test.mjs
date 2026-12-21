import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fixture} from './api-fixture.mjs';
import {mysqlFixture} from './mysql-fixture.mjs';
import {portalFixture,exampleData} from './portal-fixture.mjs';
import {LocalD1} from './db-fixture.mjs';
import {handleApi} from '../server/api.mjs';
import {phone} from '../server/domain.mjs';

test('Phone contacts allow blanks and common local/international formatting, and reject invalid values',()=>{
 for(const value of [null,undefined,'','   '])assert.equal(phone(value),'');
 assert.equal(phone('0812 3456-7890'),'081234567890');assert.equal(phone('+62 (812) 3456-7890'),'+6281234567890');
 for(const value of ['abc','08x12345678','1234','1'.repeat(16),'08+123456789','<script>08123456789</script>',123456789])assert.throws(()=>phone(value));
});

function accountClient(f){let cookie='';return async(route,body,method='POST')=>{
 const headers={'content-type':'application/json',origin:'https://abdiajar.test'};if(cookie)headers.cookie=cookie;
 const response=await handleApi(new Request('https://abdiajar.test/api/'+route,{method,headers,...(method==='GET'?{}:{body:JSON.stringify(body||{})})}),f.env);
 const next=response.headers.get('set-cookie');if(next)cookie=next.split(';')[0];return {status:response.status,data:await response.json()};
};}
async function optionalContacts(f){
 const create=async body=>{const r=await f.request('admin','members','POST',{id:crypto.randomUUID(),...body});assert.equal(r.status,200,JSON.stringify(r.data));return r.data.id;};
 const first=await create({name:'Siti Aminah',loginId:'siti.aminah',phone:'0812 3456-7890',email:'',role:'teacher'});
 const second=await create({name:'Raka Pratama',loginId:'raka.pratama',phone:'+62 813 4567 8901',role:'student'});
 let d=(await f.request('admin','bootstrap')).data;
 const teacher=d.members.find(m=>m.id===first),pupil=d.members.find(m=>m.id===second);
 assert.equal(teacher.email,null);assert.equal(teacher.phone,'081234567890');assert.equal(pupil.email,null);assert.equal(pupil.phone,'+6281345678901');assert.notEqual(teacher.accountKey,pupil.accountKey);
 const duplicate=await f.request('admin','members','POST',{id:crypto.randomUUID(),name:'Siti Nurhaliza',loginId:'siti.aminah',role:'teacher'});assert.equal(duplicate.status,409);
 for(const extra of [{email:'bukan-email'},{phone:'nomor palsu'}])assert.equal((await f.request('admin','members','POST',{id:crypto.randomUUID(),name:'Ahmad Fauzi',loginId:'ahmad.fauzi.baru',role:'teacher',...extra})).status,400);
 const student=await f.request('admin','students','POST',{id:crypto.randomUUID(),name:'Raka Pratama',grade:'6 SD',studentEmail:pupil.accountKey});assert.equal(student.status,200,JSON.stringify(student.data));
 assert.equal((await f.request('admin','students','POST',{id:crypto.randomUUID(),name:'Aisyah Putri',grade:'6 SD',studentEmail:pupil.accountKey})).status,409);
 assert.equal((await f.request('admin','students','POST',{id:crypto.randomUUID(),name:'Aisyah Putri',grade:'6 SD',studentEmail:teacher.accountKey})).status,400);
 const client=accountClient(f),password='Belajar bersama Raka Pratama!';
 const link=await f.request('admin','auth/issue-link','POST',{memberId:second});assert.equal(link.status,200);assert.equal(link.data.email,null);
 const token=new URL(link.data.activationUrl).hash.slice('#aktifkan='.length);
 const info=await client('auth/activation-info',{token});assert.equal(info.status,200);assert.equal(info.data.email,null);assert.equal(info.data.loginId,'raka.pratama');
 let r=await client('auth/activate',{token,password});assert.equal(r.status,200);assert.equal(r.data.user.email,null);assert.equal(r.data.user.phone,'+6281345678901');
 await client('auth/logout',{});r=await client('auth/login',{loginId:'raka.pratama',password});assert.equal(r.status,200);
 d=(await client('bootstrap',null,'GET')).data;assert.equal(d.students.length,1);assert.equal(d.selected.id,student.data.id);assert.equal(d.members.some(m=>m.phone||m.email),false);
 r=await f.request('admin','members/'+second,'PATCH',{name:'Raka Pratama',loginId:'raka.pratama',role:'student',active:true,email:'raka@contoh.test',phone:'0813-4567-8902'});assert.equal(r.status,200);
 assert.equal((await client('bootstrap',null,'GET')).status,401);
 assert.equal((await client('auth/login',{loginId:'raka.pratama',password})).status,200);
 d=(await client('bootstrap',null,'GET')).data;assert.equal(d.user.email,'raka@contoh.test');assert.equal(d.user.phone,'081345678902');assert.equal(d.selected.id,student.data.id);
 r=await f.request('admin','members/'+second,'PATCH',{name:'Raka Pratama',loginId:'raka.pratama',role:'student',active:true,email:'',phone:''});assert.equal(r.status,200);
 assert.equal((await client('auth/login',{loginId:'raka.pratama',password})).status,200);
 d=(await client('bootstrap',null,'GET')).data;assert.equal(d.user.email,null);assert.equal(d.user.phone,'');assert.equal(d.selected.id,student.data.id);
}
test('Accounts without email activate, log in by ID, retain editable phone contacts, and preserve isolated pupil links',async t=>{const f=await fixture();t.after(()=>f.DB.close());await optionalContacts(f);});
test('MySQL persists optional account contacts and activates email-free accounts with the same pupil isolation', {skip:!process.env.MYSQL_TEST_URL},async t=>{const f=await mysqlFixture(t);await optionalContacts(f);});

test('Contact migration backfills real email while preserving existing accounts, login IDs, credentials and pupil references',t=>{
 const DB=new LocalD1({before:'0011'});t.after(()=>DB.close());
 DB.db.exec("INSERT INTO members(id,email,name,role,created_at) VALUES('raka','raka@contoh.test','Raka Pratama','student','2026-12-10'); INSERT INTO auth_login_ids VALUES('raka','raka.pratama'); INSERT INTO auth_credentials VALUES('raka','existing-salted-hash',3,123); INSERT INTO students(id,name,grade,student_email,created_at) VALUES('raka-pupil','Raka Pratama','6 SD','raka@contoh.test','2026-12-10')");
 DB.db.exec(readFileSync(new URL('../drizzle/0011_member_contacts.sql',import.meta.url),'utf8'));
 const account=DB.db.prepare('SELECT * FROM members').get();assert.equal(account.email,'raka@contoh.test');assert.equal(account.contact_email,'raka@contoh.test');assert.equal(account.phone,'');
 assert.equal(DB.db.prepare('SELECT login_id FROM auth_login_ids').get().login_id,'raka.pratama');assert.equal(DB.db.prepare('SELECT password_hash FROM auth_credentials').get().password_hash,'existing-salted-hash');assert.equal(DB.db.prepare('SELECT student_email FROM students').get().student_email,'raka@contoh.test');
});
test('Account forms expose a telephone input, optional editable email, and send both contact values',async()=>{
 const data=exampleData();data.user.role='admin';data.members=[{id:'siti',name:'Siti Aminah',loginId:'siti.aminah',role:'teacher',active:1,email:null,phone:'081234567890'}];
 const page=portalFixture({data});page.run("memberForm('siti')");const html=page.nodes.get('#modal-root').innerHTML;
 assert.match(html,/Nomor HP/);assert.match(html,/<input[^>]*name="phone"[^>]*type="tel"/);assert.match(html,/Email kontak \(opsional\)/);
 const emailInput=html.match(/<input[^>]*name="email"[^>]*>/)[0];assert.doesNotMatch(emailInput,/required|disabled/);assert.match(html,/081234567890/);
 const source=readFileSync(new URL('../public/portal.js',import.meta.url),'utf8');assert.match(source,/phone:v\('phone'\),email:v\('email'\)/);
});
test('Pupil account picker accepts email-free students and excludes accounts already linked elsewhere',()=>{
 const data=exampleData();data.user.role='admin';data.members=[{id:'raka',name:'Raka Pratama',loginId:'raka.pratama',role:'student',active:1,email:null,accountKey:'member:raka'},{id:'aisyah',name:'Aisyah Putri',loginId:'aisyah.putri',role:'student',active:1,email:null,accountKey:'member:aisyah'}];data.students=[{id:'raka-pupil',name:'Raka Pratama',active:1,student_email:'member:raka'}];
 data.students.push({id:'unlinked-profile',name:'Nadia Rahma',grade:'6 SD',active:1});const page=portalFixture({data});page.run("studentForm('unlinked-profile')");let html=page.nodes.get('#modal-root').innerHTML;assert.match(html,/aisyah.putri/);assert.doesNotMatch(html,/value="member:raka"/);
 page.run("studentForm('raka-pupil')");html=page.nodes.get('#modal-root').innerHTML;assert.match(html,/value="member:raka" selected/);
});
