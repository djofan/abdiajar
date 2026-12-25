import {test} from 'node:test';
import assert from 'node:assert/strict';
import {LocalD1} from './db-fixture.mjs';
import {handleApi} from '../server/api.mjs';
import {digest,hashPassword,verifyPassword,validatePassword} from '../server/auth.mjs';
import {randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {loginId} from '../server/domain.mjs';
const PASSWORD='Kalimat sandi pengujian 2026!';
function fixture(options){const DB=new LocalD1(options),token=randomBytes(32).toString('base64url'),env={DB,ADMIN_EMAIL:'admin@example.test',AUTH_BOOTSTRAP_TOKEN_HASH:digest(token),AUTH_BOOTSTRAP_EXPIRES_AT:String(Date.now()+3600000)};let cookie='';const request=async(path,method='GET',body,{auth=true,origin='https://abdiajar.test',headers={}}={})=>{const h={origin,'content-type':'application/json',...headers};if(auth&&cookie)h.cookie=cookie;const r=await handleApi(new Request('https://abdiajar.test/api/'+path,{method,headers:h,body:method==='GET'?undefined:JSON.stringify(body||{})}),env);const c=r.headers.get('set-cookie');if(c)cookie=c.split(';')[0];return {status:r.status,data:await r.json(),cookie:c};};const bootstrap=()=>request('auth/activate','POST',{token,password:PASSWORD});return {DB,env,token,request,bootstrap,getCookie:()=>cookie,setCookie:v=>{cookie=v;}};}
test('Passwords use salted scrypt, preserve whitespace/Unicode, and enforce length',async()=>{const a=await hashPassword(PASSWORD),b=await hashPassword(PASSWORD);assert.notEqual(a,b);assert.equal(a.includes(PASSWORD),false);assert.equal(await verifyPassword(PASSWORD,a),true);assert.equal(await verifyPassword('wrong',a),false);const unicode='  kata sandi 🌱 yang panjang  ';assert.equal(await verifyPassword(unicode,await hashPassword(unicode)),true);assert.throws(()=>validatePassword('1234567'));assert.equal(validatePassword('delapan8'),'delapan8');assert.throws(()=>validatePassword('x'.repeat(129)));});
test('Anonymous access stays private and forged ChatGPT headers grant no access',async t=>{const f=fixture();t.after(()=>f.DB.close());const r=await f.request('bootstrap','GET',undefined,{headers:{'oai-authenticated-user-id':'owner','oai-authenticated-user-email':'admin@example.test'}});assert.equal(r.status,401);assert.equal((await f.request('auth/session')).data.user,null);});
test('Admin activation is one-time, keeps existing account IDs, and creates a secure session',async t=>{const f=fixture();t.after(()=>f.DB.close());f.DB.db.prepare("INSERT INTO members(id,user_id,email,name,role,active,created_at) VALUES('existing-admin','legacy-user','admin@example.test','Admin','admin',1,?)").run(new Date().toISOString());assert.equal((await f.request('auth/activation-info','POST',{token:f.token})).status,200);const r=await f.bootstrap();assert.equal(r.status,200);assert.equal(r.data.user.id,'existing-admin');assert.match(r.cookie,/__Host-abdiajar_session=/);assert.match(r.cookie,/HttpOnly/);assert.match(r.cookie,/Secure/);assert.match(r.cookie,/SameSite=Lax/);assert.equal((await f.request('bootstrap')).status,200);assert.equal((await f.request('auth/activate','POST',{token:f.token,password:PASSWORD})).status,400);const credentials=f.DB.db.prepare('SELECT * FROM auth_credentials').get();assert.equal(credentials.password_hash.includes(PASSWORD),false);const sessions=f.DB.db.prepare('SELECT * FROM auth_sessions').get();assert.equal(sessions.token_hash.includes(f.getCookie().split('=')[1]),false);});
test('Login returns generic failures, rotates session IDs, and logout revokes access',async t=>{const f=fixture();t.after(()=>f.DB.close());await f.bootstrap();const first=f.getCookie();const unknown=await f.request('auth/login','POST',{loginId:'nobody',password:PASSWORD});const wrong=await f.request('auth/login','POST',{loginId:'admin',password:'invalid-password'});assert.equal(unknown.status,401);assert.equal(unknown.data.error,wrong.data.error);const ok=await f.request('auth/login','POST',{loginId:'ADMIN',password:PASSWORD});assert.equal(ok.status,200);assert.notEqual(f.getCookie(),first);assert.equal((await f.request('auth/logout','POST',{})).status,200);assert.equal((await f.request('bootstrap')).status,401);});
test('All three roles activate with assigned roles; invitation cannot be replayed or used after expiry',async t=>{const f=fixture();t.after(()=>f.DB.close());await f.bootstrap();const admin=f.getCookie();for(const role of ['teacher','student','admin']){f.setCookie(admin);const member=await f.request('members','POST',{id:crypto.randomUUID(),email:role+'-new@example.test',name:role,role});assert.equal(member.status,200);const link=await f.request('auth/issue-link','POST',{memberId:member.data.id});assert.equal(link.status,200);const token=new URL(link.data.activationUrl).hash.slice('#aktifkan='.length);f.setCookie('');const active=await f.request('auth/activate','POST',{token,password:PASSWORD,role:'admin'});assert.equal(active.status,200);assert.equal(active.data.user.role,role);assert.equal((await f.request('auth/activate','POST',{token,password:PASSWORD})).status,400);if(role==='student')assert.equal((await f.request('members','POST',{name:'X'})).status,403);}
 f.setCookie(admin);const m=await f.request('members','POST',{email:'expired@example.test',name:'Expired',role:'student'});const link=await f.request('auth/issue-link','POST',{memberId:m.data.id});const token=new URL(link.data.activationUrl).hash.slice(10);f.DB.db.prepare('UPDATE auth_tokens SET expires_at=? WHERE token_hash=?').run(Date.now()-1,digest(token));assert.equal((await f.request('auth/activate','POST',{token,password:PASSWORD})).status,400);});
test('Password changes revoke other sessions and require current password',async t=>{const f=fixture();t.after(()=>f.DB.close());await f.bootstrap();const old=f.getCookie();const invalid=await f.request('auth/password','POST',{currentPassword:'wrong',password:'Kalimat sandi baru yang kuat!'});assert.equal(invalid.status,400);const changed=await f.request('auth/password','POST',{currentPassword:PASSWORD,password:'Kalimat sandi baru yang kuat!'});assert.equal(changed.status,200);const fresh=f.getCookie();assert.notEqual(fresh,old);f.setCookie(old);assert.equal((await f.request('bootstrap')).status,401);f.setCookie(fresh);assert.equal((await f.request('bootstrap')).status,200);assert.equal((await f.request('auth/login','POST',{loginId:'admin',password:PASSWORD})).status,401);});
test('Password reset requires admin reauthentication and revokes target sessions',async t=>{const f=fixture();t.after(()=>f.DB.close());await f.bootstrap();const admin=f.getCookie();const m=await f.request('members','POST',{email:'reset@example.test',name:'Reset',role:'student'});const link=await f.request('auth/issue-link','POST',{memberId:m.data.id});const token=new URL(link.data.activationUrl).hash.slice(10);await f.request('auth/activate','POST',{token,password:PASSWORD});const previous=f.getCookie();f.setCookie(admin);assert.equal((await f.request('auth/issue-link','POST',{memberId:m.data.id})).status,403);const reset=await f.request('auth/issue-link','POST',{memberId:m.data.id,currentPassword:PASSWORD});const resetToken=new URL(reset.data.activationUrl).hash.slice(10);await f.request('auth/activate','POST',{token:resetToken,password:'Password siswa yang baru 2026!'});f.setCookie(previous);assert.equal((await f.request('bootstrap')).status,401);});
test('Admin directly changes another account password and ends its sessions and old links',async t=>{
 const f=fixture();t.after(()=>f.DB.close());await f.bootstrap();const admin=f.getCookie();
 const m=await f.request('members','POST',{name:'Ahmad Fauzi',loginId:'ahmad.fauzi',role:'teacher'});
 const link=await f.request('auth/issue-link','POST',{memberId:m.data.id});const token=new URL(link.data.activationUrl).hash.slice(10);
 assert.equal((await f.request('auth/admin-password','POST',{memberId:m.data.id,password:'singkat'})).status,400);
 const first=await f.request('auth/admin-password','POST',{memberId:m.data.id,password:'Password tutor awal 2026!'});assert.equal(first.status,200);assert.equal(first.data.loginId,'ahmad.fauzi');
 f.setCookie('');assert.equal((await f.request('auth/activate','POST',{token,password:PASSWORD})).status,400);
 assert.equal((await f.request('auth/login','POST',{loginId:'ahmad.fauzi',password:'Password tutor awal 2026!'})).status,200);const tutorSession=f.getCookie();
 assert.equal((await f.request('auth/admin-password','POST',{memberId:m.data.id,password:'Tutor tidak boleh ubah akun lain!'})).status,403);
 f.setCookie(admin);assert.equal((await f.request('auth/admin-password','POST',{memberId:m.data.id,password:'Password tutor baru 2026!'})).status,200);
 f.setCookie(tutorSession);assert.equal((await f.request('bootstrap')).status,401);
 assert.equal((await f.request('auth/login','POST',{loginId:'ahmad.fauzi',password:'Password tutor awal 2026!'})).status,401);
 assert.equal((await f.request('auth/login','POST',{loginId:'ahmad.fauzi',password:'Password tutor baru 2026!'})).status,200);
});
test('Admin can change own password from account access and must log in again',async t=>{
 const f=fixture();t.after(()=>f.DB.close());const initial=await f.bootstrap(),old=f.getCookie();
 const changed=await f.request('auth/admin-password','POST',{memberId:initial.data.user.id,password:'Password admin baru 2026!'});
 assert.equal(changed.status,200);assert.equal(changed.data.self,true);assert.match(changed.cookie,/Max-Age=0/);
 f.setCookie(old);assert.equal((await f.request('bootstrap')).status,401);
 assert.equal((await f.request('auth/login','POST',{loginId:'admin',password:PASSWORD})).status,401);
 assert.equal((await f.request('auth/login','POST',{loginId:'admin',password:'Password admin baru 2026!'})).status,200);
});
test('Admin creates an account with a password that works immediately',async t=>{
 const f=fixture();t.after(()=>f.DB.close());await f.bootstrap();
 const created=await f.request('members','POST',{name:'Ahmad Fauzi',loginId:'ahmad.fauzi',role:'teacher',password:'Password Ahmad yang aman 2026!'});
 assert.equal(created.status,200);f.setCookie('');
 const login=await f.request('auth/login','POST',{loginId:'ahmad.fauzi',password:'Password Ahmad yang aman 2026!'});
 assert.equal(login.status,200);assert.equal(login.data.user.role,'teacher');
});
test('Admin creates a student profile and login with a password in one request',async t=>{
 const f=fixture();t.after(()=>f.DB.close());await f.bootstrap();
 const created=await f.request('students','POST',{createAccount:true,name:'Raka Pratama',grade:'6 SD',school:'SD Cendekia',loginId:'raka.pratama',phone:'081234567890',password:'Password Raka yang aman 2026!'});
 assert.equal(created.status,200,JSON.stringify(created.data));f.setCookie('');
 const login=await f.request('auth/login','POST',{loginId:'raka.pratama',password:'Password Raka yang aman 2026!'});
 assert.equal(login.status,200);assert.equal(login.data.user.role,'student');
 assert.equal((await f.request('bootstrap')).data.selected.id,created.data.id);
});
test('Disabled accounts, idle/expired sessions, CSRF and brute-force attempts are rejected',async t=>{const f=fixture();t.after(()=>f.DB.close());await f.bootstrap();const cookie=f.getCookie();f.DB.db.prepare('UPDATE auth_sessions SET last_seen_at=?').run(Date.now()-3*3600000);assert.equal((await f.request('bootstrap')).status,401);await f.request('auth/login','POST',{loginId:'admin',password:PASSWORD});f.DB.db.prepare('UPDATE auth_sessions SET expires_at=?').run(Date.now()-1);assert.equal((await f.request('bootstrap')).status,401);assert.equal((await f.request('auth/login','POST',{loginId:'admin',password:PASSWORD},{origin:'https://evil.test'})).status,403);f.DB.db.prepare('UPDATE members SET active=0').run();assert.equal((await f.request('auth/login','POST',{loginId:'admin',password:PASSWORD})).status,401);for(let i=0;i<8;i++)await f.request('auth/login','POST',{loginId:'blocked',password:PASSWORD});assert.equal((await f.request('auth/login','POST',{loginId:'blocked',password:PASSWORD})).status,429);});

test('Logout-all revokes sessions across devices and authorization changes invalidate pending links',async t=>{const f=fixture();t.after(()=>f.DB.close());await f.bootstrap();const first=f.getCookie();f.setCookie('');await f.request('auth/login','POST',{loginId:'admin',password:PASSWORD});const second=f.getCookie();await f.request('auth/logout-all','POST',{});for(const cookie of [first,second]){f.setCookie(cookie);assert.equal((await f.request('bootstrap')).status,401);}await f.request('auth/login','POST',{loginId:'admin',password:PASSWORD});const m=await f.request('members','POST',{email:'pending@example.test',name:'Pending',role:'student'});const link=await f.request('auth/issue-link','POST',{memberId:m.data.id});await f.request('members/'+m.data.id,'PATCH',{name:'Pending',role:'student',active:false});await f.request('members/'+m.data.id,'PATCH',{name:'Pending',role:'student',active:true});const token=new URL(link.data.activationUrl).hash.slice(10);assert.equal((await f.request('auth/activate','POST',{token,password:PASSWORD})).status,400);});

test('Plain HTTP is refused in production and allowed only for explicitly configured local previews',async t=>{const f=fixture();t.after(()=>f.DB.close());const req=url=>new Request(url);assert.equal((await handleApi(req('http://abdiajar.test/api/auth/session'),f.env)).status,400);f.env.AUTH_LOCAL_HTTP='true';assert.equal((await handleApi(req('http://abdiajar.test/api/auth/session'),f.env)).status,400);assert.equal((await handleApi(req('http://127.0.0.1:5173/api/auth/session'),f.env)).status,200);});

test('Login IDs normalize case, reject email/invalid input, and share the account rate limit',async t=>{
 const f=fixture();t.after(()=>f.DB.close());await f.bootstrap();
 assert.equal(loginId('  Siswa.001_A  '),'siswa.001_a');
 for(const invalid of ['ab','a'.repeat(41),'admin@example.test','dua kata','-admin','siswa/01',null,42])assert.throws(()=>loginId(invalid));
 const logged=await f.request('auth/login','POST',{loginId:'  ADMIN  ',password:PASSWORD});
 assert.equal(logged.status,200);assert.equal(logged.data.user.loginId,'admin');
 assert.equal((await f.request('auth/session')).data.login,'id_password');
 assert.equal((await f.request('bootstrap')).data.user.loginId,'admin');
 assert.equal((await f.request('auth/login','POST',{email:'admin@example.test',password:PASSWORD})).status,400);
 assert.equal((await f.request('auth/login','POST',{loginId:'admin@example.test',password:PASSWORD})).status,400);
 for(let n=0;n<8;n++)assert.equal((await f.request('auth/login','POST',{loginId:n%2?'  NOBODY  ':'nobody',password:PASSWORD})).status,401);
 assert.equal((await f.request('auth/login','POST',{loginId:'Nobody',password:PASSWORD})).status,429);
});

test('IDs are unique atomically; renaming revokes old sessions/links and preserves the password and member',async t=>{
 const f=fixture();t.after(()=>f.DB.close());await f.bootstrap();const admin=f.getCookie();
 const created=await f.request('members','POST',{loginId:'  Kak.Nabila_01  ',email:'nabila@example.test',name:'Kak Nabila',role:'teacher'});
 assert.equal(created.status,200);assert.equal(created.data.loginId,'kak.nabila_01');const memberId=created.data.id;
 const duplicate=await f.request('members','POST',{loginId:'KAK.NABILA_01',email:'duplicate@example.test',name:'Duplicate',role:'student'});
 assert.equal(duplicate.status,409);assert.match(duplicate.data.error,/ID login sudah digunakan/);
 assert.equal(f.DB.db.prepare('SELECT count(*) AS n FROM members WHERE email=?').get('duplicate@example.test').n,0);
 const link=await f.request('auth/issue-link','POST',{memberId});const token=new URL(link.data.activationUrl).hash.slice(10);
 assert.equal(link.data.loginId,'kak.nabila_01');assert.equal((await f.request('auth/activation-info','POST',{token})).data.loginId,'kak.nabila_01');
 const activated=await f.request('auth/activate','POST',{token,password:PASSWORD});assert.equal(activated.data.user.loginId,'kak.nabila_01');const targetSession=f.getCookie();
 const originalHash=f.DB.db.prepare('SELECT password_hash FROM auth_credentials WHERE member_id=?').get(memberId).password_hash;
 f.setCookie(admin);
 const badEdit=await f.request('members/'+memberId,'PATCH',{loginId:'ADMIN',name:'Should roll back',role:'student',active:false});
 assert.equal(badEdit.status,409);assert.equal(f.DB.db.prepare('SELECT name,role,active FROM members WHERE id=?').get(memberId).name,'Kak Nabila');
 f.setCookie(targetSession);assert.equal((await f.request('bootstrap')).status,200);f.setCookie(admin);
 const reset=await f.request('auth/issue-link','POST',{memberId,currentPassword:PASSWORD});
 const changed=await f.request('members/'+memberId,'PATCH',{loginId:'guru.nabila',name:'Kak Nabila',role:'teacher',active:true});assert.equal(changed.status,200);
 f.setCookie(targetSession);assert.equal((await f.request('bootstrap')).status,401);
 assert.equal((await f.request('auth/activation-info','POST',{token:new URL(reset.data.activationUrl).hash.slice(10)})).status,400);
 assert.equal((await f.request('auth/login','POST',{loginId:'kak.nabila_01',password:PASSWORD})).status,401);
 const fresh=await f.request('auth/login','POST',{loginId:'GURU.NABILA',password:PASSWORD});assert.equal(fresh.status,200);assert.equal(fresh.data.user.id,memberId);
 assert.equal(f.DB.db.prepare('SELECT password_hash FROM auth_credentials WHERE member_id=?').get(memberId).password_hash,originalHash);
});

test('Student accounts get distinct IDs when contact email prefixes collide; parent contacts cannot create accounts',async t=>{
 const f=fixture();t.after(()=>f.DB.close());await f.bootstrap();
 for(const [name,address] of [['Raka','raka@school.test'],['Raka B','raka@other.test']])assert.equal((await f.request('students','POST',{name,grade:'6 SD',studentEmail:address,parentEmail:'retired@family.test'})).status,200);
 const ids=f.DB.db.prepare("SELECT l.login_id,m.email FROM auth_login_ids l JOIN members m ON m.id=l.member_id WHERE m.role='student'").all();
 assert.equal(ids.length,2);assert.notEqual(ids[0].login_id,ids[1].login_id);for(const a of ids)assert.equal(loginId(a.login_id),a.login_id);
 assert.equal(f.DB.db.prepare("SELECT count(*) AS n FROM members WHERE email='retired@family.test'").get().n,0);
 const pupil=f.DB.db.prepare("SELECT * FROM students WHERE student_email='raka@school.test'").get();
 assert.equal((await f.request('students/'+pupil.id,'PATCH',{name:pupil.name,grade:pupil.grade,studentEmail:pupil.student_email,parentEmail:'another@family.test',revision:0})).status,200);
 assert.equal(f.DB.db.prepare("SELECT count(*) AS n FROM members WHERE email='another@family.test'").get().n,0);
});

async function legacyParent(f){
 const now=Date.now(),id='legacy-parent',token=randomBytes(32).toString('base64url'),session=randomBytes(32).toString('base64url');
 f.DB.db.prepare("INSERT INTO members(id,email,name,role,active,created_at) VALUES(?,'old-parent@example.test','Old parent','parent',1,?)").run(id,new Date().toISOString());
 f.DB.db.prepare('INSERT INTO auth_login_ids(member_id,login_id) VALUES(?,?)').run(id,'orangtua');
 f.DB.db.prepare('INSERT INTO auth_credentials(member_id,password_hash,version,updated_at) VALUES(?,?,1,?)').run(id,await hashPassword(PASSWORD),now);
 f.DB.db.prepare('INSERT INTO auth_sessions VALUES(?,?,1,?,?,?)').run(digest(session),id,now,now+3600000,now);
 const admin=f.DB.db.prepare("SELECT id FROM members WHERE role='admin'").get().id;
 f.DB.db.prepare("INSERT INTO auth_tokens(token_hash,member_id,purpose,credential_version,expires_at,created_by,created_at) VALUES(?,?,'reset',1,?,?,?)").run(digest(token),id,now+3600000,admin,now);
 return {id,token,cookie:'__Host-abdiajar_session='+session};
}

test('Retired parent roles cannot login, reuse sessions, activate, reset, or regain access even before migration',async t=>{
 const f=fixture({skip:['0006_retire_parent_accounts.sql']});t.after(()=>f.DB.close());await f.bootstrap();const admin=f.getCookie(),old=await legacyParent(f);
 assert.equal((await f.request('auth/login','POST',{loginId:'orangtua',password:PASSWORD})).status,401);
 f.setCookie(old.cookie);assert.equal((await f.request('auth/session')).data.user,null);assert.equal((await f.request('bootstrap')).status,401);
 for(const path of ['auth/activation-info','auth/activate'])assert.equal((await f.request(path,'POST',{token:old.token,password:PASSWORD})).status,400);
 f.setCookie(admin);assert.equal((await f.request('auth/issue-link','POST',{memberId:old.id,currentPassword:PASSWORD})).status,404);
 assert.equal((await f.request('members/'+old.id,'PATCH',{name:'Old parent',role:'student',active:true})).status,404);
 assert.equal((await f.request('members','POST',{name:'Parent',email:'parent@example.test',role:'parent'})).status,400);
 const teacher=await f.request('members','POST',{name:'Teacher',email:'teacher@example.test',role:'teacher'});
 assert.equal((await f.request('members/'+teacher.data.id,'PATCH',{name:'Teacher',role:'parent',active:true})).status,400);
 assert.equal((await f.request('bootstrap')).data.members.some(m=>m.role==='parent'),false);
 assert.equal((await f.request('students','POST',{name:'Invalid reuse',grade:'6 SD',studentEmail:'old-parent@example.test'})).status,409);
});

test('Parent retirement migration removes all credentials while preserving linked history and other accounts',async t=>{
 const f=fixture({skip:['0006_retire_parent_accounts.sql']});t.after(()=>f.DB.close());await f.bootstrap();const old=await legacyParent(f);
 const pupil=(await f.request('students','POST',{name:'Raka',grade:'6 SD',studentEmail:'raka@example.test'})).data.id;
 const admin=f.DB.db.prepare("SELECT id FROM members WHERE role='admin'").get().id;
 const enrollment=(await f.request('enrollments','POST',{studentId:pupil,programId:'math',teacherId:admin,total:4,rate:75000})).data.id;
 const invoice=(await f.request('invoices','POST',{enrollmentId:enrollment,title:'Historical payment',quantity:2,due:'2099-01-01',period:'Paket'})).data.id;
 f.DB.db.prepare("UPDATE invoices SET created_by=?,status='paid',paid_at=? WHERE id=?").run(old.id,new Date().toISOString(),invoice);
 f.DB.db.prepare("INSERT INTO audit_log(id,member_id,action,entity_id,description,created_at) VALUES('old-audit',?,'invoice.confirm',?,'Historical payment',?)").run(old.id,invoice,new Date().toISOString());
 const tables=['students','enrollments','sessions','invoices','attempts','audit_log'];
 const snapshot=()=>tables.map(table=>f.DB.db.prepare('SELECT * FROM '+table+' ORDER BY id').all());const before=snapshot();
 const adminHash=f.DB.db.prepare('SELECT password_hash FROM auth_credentials WHERE member_id=?').get(admin).password_hash;
 f.DB.db.exec(readFileSync(new URL('../drizzle/0006_retire_parent_accounts.sql',import.meta.url),'utf8'));
 assert.deepEqual(snapshot(),before);assert.equal(f.DB.db.prepare('SELECT active FROM members WHERE id=?').get(old.id).active,0);
 for(const table of ['auth_credentials','auth_sessions','auth_tokens','auth_login_ids'])assert.equal(f.DB.db.prepare('SELECT count(*) AS n FROM '+table+' WHERE member_id=?').get(old.id).n,0);
 assert.equal(f.DB.db.prepare('SELECT password_hash FROM auth_credentials WHERE member_id=?').get(admin).password_hash,adminHash);
 assert.deepEqual(f.DB.db.prepare('PRAGMA foreign_key_check').all(),[]);
 assert.throws(()=>f.DB.db.prepare("UPDATE members SET active=1 WHERE id=?").run(old.id),/Unsupported account role/);
 assert.throws(()=>f.DB.db.prepare("INSERT INTO members(id,email,name,role,created_at) VALUES('new-parent','new-parent@example.test','Parent','parent','2026-12-02')").run(),/Unsupported account role/);
 assert.equal((await f.request('bootstrap')).status,200);
});
