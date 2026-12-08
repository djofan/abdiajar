import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mysqlSQL,mysqlConfig} from '../server/mysql-d1.mjs';
import {migrateMysql} from '../server/mysql-migrations.mjs';
import {getRuntimeEnvironment,runWithRuntimeEnvironment,runtimeRequest} from '../server/runtime-env.mjs';
import {mysqlFixture} from './mysql-fixture.mjs';
import {today} from '../server/domain.mjs';
import {randomBytes} from 'node:crypto';
import {digest} from '../server/auth.mjs';
import {handleApi} from '../server/api.mjs';
const integration={skip:!process.env.MYSQL_TEST_URL};

test('MySQL uses verified TLS for hosting and only permits plaintext on local development',()=>{
 const config=mysqlConfig({MYSQL_URL:'mysql://account:p%40ss@db.example/abdiajar'});assert.equal(config.ssl.rejectUnauthorized,true);assert.equal(config.ssl.verifyIdentity,true);assert.equal(config.password,'p@ss');assert.equal(config.multipleStatements,false);
 assert.throws(()=>mysqlConfig({MYSQL_URL:'mysql://root@db.example/app',MYSQL_SSL_MODE:'disabled'}),/loopback/);
 assert.throws(()=>mysqlConfig({MYSQL_URL:'mysql://root@localhost/app',MYSQL_SSL_MODE:'disabled',VERCEL:'1'}),/loopback/);
 assert.throws(()=>mysqlConfig({MYSQL_URL:'mysql://root@localhost/app',MYSQL_CONNECTION_LIMIT:'100'}),/between/);
});

test('MySQL conversion keeps literal text intact and preserves guarded audit statements',()=>{
 assert.match(mysqlSQL("SELECT 'changes() key AS INTEGER' AS literal").sql,/'changes\(\) key AS INTEGER'/);
 assert.match(mysqlSQL('INSERT INTO audit_log(id) SELECT ? WHERE changes()>0').sql,/FROM DUAL WHERE ROW_COUNT\(\)>0/);
 assert.match(mysqlSQL('INSERT INTO auth_login_ids(member_id,login_id) VALUES(?,?) ON CONFLICT(member_id) DO NOTHING').sql,/ON DUPLICATE KEY UPDATE/);
});

test('Runtime isolates request bindings and trusts Vercel IP headers only in its own environment',async()=>{
 const a={DB:{id:'a'}},b={DB:{id:'b'}};
 const results=await Promise.all([runWithRuntimeEnvironment(a,async()=>{await Promise.resolve();return getRuntimeEnvironment();}),runWithRuntimeEnvironment(b,async()=>{await Promise.resolve();return getRuntimeEnvironment();})]);assert.equal(results[0],a);assert.equal(results[1],b);
 const before=process.env.VERCEL;process.env.VERCEL='1';try{
  const r=runtimeRequest(new Request('https://app.example/api/auth/login',{method:'POST',headers:{'cf-connecting-ip':'attacker','x-vercel-forwarded-for':'203.0.113.5'},body:'{"loginId":"owner"}'}));
  assert.equal(r.headers.get('cf-connecting-ip'),'203.0.113.5');assert.equal(await r.text(),'{"loginId":"owner"}');
  assert.equal(runtimeRequest(new Request('https://app.example',{headers:{'cf-connecting-ip':'attacker'}})).headers.get('cf-connecting-ip'),null);
 }finally{if(before===undefined)delete process.env.VERCEL;else process.env.VERCEL=before;}
});

test('MySQL migrations are repeatable and failed batches roll back both business and audit records',integration,async t=>{
 const f=await mysqlFixture(t);assert.deepEqual(await migrateMysql(f.DB),[]);
 assert.equal(await f.DB.prepare('SELECT count(*) AS n FROM courses').first('n'),6);
 const before=await f.DB.prepare('SELECT count(*) AS n FROM students').first('n');
 await assert.rejects(f.DB.batch([f.DB.prepare("INSERT INTO students(id,name,grade,created_at) VALUES('rollback','Transient','6 SD',?)").bind(new Date().toISOString()),f.DB.prepare("INSERT INTO students(id,name,grade,created_at) VALUES('rollback','Duplicate','6 SD',?)").bind(new Date().toISOString())]));
 assert.equal(await f.DB.prepare('SELECT count(*) AS n FROM students').first('n'),before);
 const beforeAudit=await f.DB.prepare('SELECT count(*) AS n FROM audit_log').first('n');
 const r=await f.request('admin','students/'+f.student,'PATCH',{name:'Stale',grade:'6 SD',studentEmail:'kid@example.test',active:true,revision:999});assert.equal(r.status,409);
 assert.equal(await f.DB.prepare('SELECT count(*) AS n FROM audit_log').first('n'),beforeAudit);
});

test('MySQL group backup attendance, daily reports, manual bills and tutor payout work with correct ownership',integration,async t=>{
 const f=await mysqlFixture(t),classId=await f.create('classes',{courseId:'math',name:'Grup A',teacherId:f.teacher,kind:'group',capacity:2,feeRate:60000});
 const a=await f.create('classes/'+classId+'/enroll',{studentId:f.student,packageChoice:'4',rate:75000});
 const b=await f.create('classes/'+classId+'/enroll',{studentId:f.other,packageChoice:'8',rate:50000});
 const x=await f.create('classes/'+classId+'/meetings',{date:'2099-07-15',time:'10:00',duration:60,mode:'Daring'});
 let r=await f.request('admin','meetings/'+x,'PATCH',{action:'assign-teacher',teacherId:f.backup,feeRate:80000,reason:'Tutor utama berhalangan',revision:0});assert.equal(r.status,200,JSON.stringify(r.data));
 await f.DB.prepare("UPDATE class_meetings SET date='2020-07-15' WHERE id=?").bind(x).run();await f.DB.prepare("UPDATE sessions SET date='2020-07-15' WHERE class_meeting_id=?").bind(x).run();
 let state=(await f.request('backup','meetings/'+x)).data;assert.equal(state.roster.length,2);
 for(const s of state.roster){
  const body=s.enrollment_id===a?{action:'complete',attendance:'present',topic:'Pecahan',progress:'Memahami pecahan.',score:90,revision:s.revision}:{action:'attendance',attendance:'excused',attendanceNote:'Kegiatan sekolah',revision:s.revision};
  r=await f.request('backup','sessions/'+s.id,'PATCH',body);assert.equal(r.status,200,JSON.stringify(r.data));
 }
 state=(await f.request('backup','meetings/'+x)).data;
 r=await f.request('backup','meetings/'+x+'/teaching-attendance','POST',{confirmed:true,meetingRevision:state.meeting.revision,revision:0,note:'Selesai mengajar'});assert.equal(r.status,200,JSON.stringify(r.data));const attendance=r.data.id;
 assert.equal((await f.DB.prepare('SELECT fee_rate FROM teaching_attendance WHERE id=?').bind(attendance).first()).fee_rate,80000);
 r=await f.request('admin','teaching-attendance/'+attendance,'PATCH',{action:'approve',revision:0});assert.equal(r.status,200,JSON.stringify(r.data));
 const batch=await f.create('payroll',{teacherId:f.backup,from:'2020-07-01',to:'2020-07-31',due:today()});
 r=await f.request('admin','payroll/'+batch,'PATCH',{action:'pay',paidOn:today(),method:'Transfer bank',reference:'TEST PAYOUT',revision:0});assert.equal(r.status,200,JSON.stringify(r.data));
 assert.equal(await f.DB.prepare('SELECT total FROM payroll_batches WHERE id=?').bind(batch).first('total'),80000);
 const bill=await f.create('invoices',{enrollmentId:a,title:'Paket 4 pertemuan',quantity:4,due:'2099-07-31',period:'Juli'});
 r=await f.request('admin','invoices/'+bill,'PATCH',{action:'record-payment',paidOn:today(),method:'Transfer bank',reference:'TEST RECEIPT',revision:0});assert.equal(r.status,200,JSON.stringify(r.data));
 const school=(await f.request('admin','school?from=2020-07-01&to=2020-07-31')).data;assert.equal(school.packages.find(e=>e.id===a).completed,1);assert.equal(school.packages.find(e=>e.id===b).completed,0);
 const pupil=(await f.request('student','bootstrap')).data;assert.equal(pupil.students.length,1);assert.equal(pupil.invoices[0].status,'paid');assert.equal(pupil.invoices[0].amount,300000);assert.equal(pupil.school,null);assert.equal(JSON.stringify(pupil).includes('active_student_email'),false);
 const backup=(await f.request('backup','bootstrap')).data;assert.equal(backup.invoices.length,0);assert.equal(backup.students[0].student_email,null);assert.equal(JSON.stringify(backup).includes('active_student_email'),false);
 assert.equal((await f.request('other','bootstrap?student='+f.student)).status,403);
 assert.equal((await f.request('student','payroll/'+batch)).status,403);
});

test('MySQL legacy enrolment and schedule guards preserve one private class, reject collisions, and enforce revisions',integration,async t=>{
 const f=await mysqlFixture(t),enrollment=await f.create('enrollments',{studentId:f.student,programId:'math',teacherId:f.teacher,total:4,rate:75000});
 assert.equal(await f.DB.prepare('SELECT class_id FROM enrollments WHERE id=?').bind(enrollment).first('class_id'),'legacy-'+enrollment);
 const session=await f.create('sessions',{enrollmentId:enrollment,date:'2099-08-15',time:'10:00',duration:60,mode:'Daring'});
 const r=await f.request('admin','sessions/'+session,'PATCH',{action:'edit',date:'2099-08-15',time:'11:00',duration:60,mode:'Daring',revision:0});assert.equal(r.status,200,JSON.stringify(r.data));
 assert.equal(await f.DB.prepare('SELECT time FROM class_meetings WHERE id=?').bind('legacy-'+session).first('time'),'11:00');
 assert.equal((await f.request('admin','sessions/'+session,'PATCH',{action:'cancel',reason:'Stale',revision:0})).status,409);
 const other=await f.create('enrollments',{studentId:f.other,programId:'sains',teacherId:f.teacher,total:4,rate:75000});
 assert.equal((await f.request('admin','sessions','POST',{enrollmentId:other,date:'2099-08-15',time:'11:30',duration:60,mode:'Daring'})).status,409);
});

test('MySQL activates the first administrator, rejects a reused link, and supports ID/password login',integration,async t=>{
 const f=await mysqlFixture(t),token=randomBytes(32).toString('base64url');
 const env={DB:f.DB,ADMIN_EMAIL:'freshowner@example.test',AUTH_BOOTSTRAP_TOKEN_HASH:digest(token),AUTH_BOOTSTRAP_EXPIRES_AT:String(Date.now()+3600000)};
 const request=async(path,body)=>{
  const response=await handleApi(new Request('https://app.example/api/auth/'+path,{method:'POST',headers:{origin:'https://app.example','content-type':'application/json'},body:JSON.stringify(body)}),env);
  return {status:response.status,data:await response.json(),cookie:response.headers.get('set-cookie')};
 };
 const info=await request('activation-info',{token});assert.equal(info.status,200,JSON.stringify(info.data));
 const password='Ephemeral MySQL fixture password 2026!';
 let r=await request('activate',{token,password});assert.equal(r.status,200,JSON.stringify(r.data));assert.match(r.cookie,/Secure/);assert.equal(r.data.user.role,'admin');
 r=await request('activate',{token,password});assert.equal(r.status,400);
 r=await request('login',{loginId:info.data.loginId,password});assert.equal(r.status,200,JSON.stringify(r.data));assert.equal(r.data.user.email,'freshowner@example.test');
 r=await request('login',{loginId:info.data.loginId,password:'wrong password'});assert.equal(r.status,401);
});

test('MySQL saves and grades tryouts server-side and rejects access by other pupils',integration,async t=>{
 const f=await mysqlFixture(t);let r=await f.request('student','attempts','POST',{studentId:f.student,type:'matematika'});assert.equal(r.status,200,JSON.stringify(r.data));const attempt=r.data.attempt;
 assert.equal(attempt.questions.length,30);assert.equal('a' in attempt.questions[0],false);
 r=await f.request('student','attempts/'+attempt.id,'PATCH',{answers:{0:[2],1:[3],4:[0,1,2,3]},flags:[4],current:4,revision:0});assert.equal(r.status,200,JSON.stringify(r.data));
 r=await f.request('student','attempts/'+attempt.id+'/submit','POST',{revision:1});assert.equal(r.status,200,JSON.stringify(r.data));assert.equal(r.data.attempt.score,10);assert.equal(r.data.attempt.correct,3);
 assert.equal((await f.request('other','results/'+attempt.id)).status,403);
});

test('Concurrent MySQL admissions cannot exceed one available class slot',integration,async t=>{
 const f=await mysqlFixture(t),classId=await f.create('classes',{courseId:'math',name:'Privat satu tempat',teacherId:f.teacher,kind:'private',capacity:1,feeRate:60000});
 const results=await Promise.all([f.student,f.other].map(studentId=>f.request('admin','classes/'+classId+'/enroll','POST',{studentId,total:4,rate:50000})));
 assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
 assert.equal(await f.DB.prepare("SELECT count(*) AS n FROM enrollments WHERE class_id=? AND status='active'").bind(classId).first('n'),1);
});
