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
import {mysqlUpdateSelection} from '../server/mysql-guards.mjs';
const integration={skip:!process.env.MYSQL_TEST_URL};

test('MySQL uses verified TLS for hosting and only permits plaintext on local development',()=>{
 const config=mysqlConfig({MYSQL_URL:'mysql://account:p%40ss@db.example/abdiajar'});assert.equal(config.ssl.rejectUnauthorized,true);assert.equal(config.ssl.verifyIdentity,true);assert.equal(config.password,'p@ss');assert.equal(config.multipleStatements,false);
 assert.equal(config.allowPublicKeyRetrieval,false);
 const loopback=mysqlConfig({MYSQL_URL:'mysql://account@127.0.0.1/abdiajar',MYSQL_SSL_MODE:'disabled'});assert.equal(loopback.allowPublicKeyRetrieval,true);assert.equal(loopback.ssl,undefined);
 assert.throws(()=>mysqlConfig({MYSQL_URL:'mysql://root@db.example/app',MYSQL_SSL_MODE:'disabled'}),/loopback/);
 assert.throws(()=>mysqlConfig({MYSQL_URL:'mysql://root@localhost/app',MYSQL_SSL_MODE:'disabled',VERCEL:'1'}),/loopback/);
 assert.throws(()=>mysqlConfig({MYSQL_URL:'mysql://root@localhost/app',MYSQL_CONNECTION_LIMIT:'100'}),/between/);
 const serverless=mysqlConfig({MYSQL_URL:'mysql://account@db.example/abdiajar',MYSQL_CONNECTION_LIMIT:'3',VERCEL:'1'});assert.equal(serverless.connectionLimit,1);assert.equal(serverless.maxIdle,0);
});

test('MySQL conversion keeps literal text intact and preserves guarded audit statements',()=>{
 assert.match(mysqlSQL("SELECT 'changes() key AS INTEGER' AS literal").sql,/'changes\(\) key AS INTEGER'/);
 assert.match(mysqlSQL('INSERT INTO audit_log(id) SELECT ? WHERE changes()>0').sql,/FROM DUAL WHERE ROW_COUNT\(\)>0/);
 assert.match(mysqlSQL('INSERT INTO auth_login_ids(member_id,login_id) VALUES(?,?) ON CONFLICT(member_id) DO NOTHING').sql,/ON DUPLICATE KEY UPDATE/);
 assert.match(mysqlSQL('INSERT INTO auth_credentials(member_id,password_hash,version,updated_at) VALUES(?,?,1,?) ON CONFLICT(member_id) DO UPDATE SET password_hash=excluded.password_hash,version=auth_credentials.version+1,updated_at=excluded.updated_at').sql,/ON DUPLICATE KEY UPDATE password_hash=VALUES\(password_hash\),version=auth_credentials.version\+1/);
});

test('MySQL application guards select only rows matched by an update, preserving nested and literal placeholders',()=>{
 assert.deepEqual(mysqlUpdateSelection("UPDATE class_meetings SET note='WHERE ? escaped ''quote''',fee_override=(SELECT ? WHERE ?=1),teacher_id=? WHERE id=? AND revision=?",[70000,1,'teacher','meeting',3]),{table:'class_meetings',where:'WHERE id=? AND revision=?',args:['meeting',3]});
 assert.deepEqual(mysqlUpdateSelection('UPDATE payroll_batches SET total=?',[42]),{table:'payroll_batches',where:'',args:[]});
 assert.equal(mysqlUpdateSelection('UPDATE sessions SET note=? WHERE id=?',['text','id']),null);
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

test('Self-hosted HTTPS proxy reconstructs the public request origin for CSRF validation',async()=>{
 const previous=process.env.APP_ORIGIN;
 process.env.APP_ORIGIN='https://abdiajar.com';
 try{
  const headers={host:'abdiajar.com','x-forwarded-proto':'https',origin:'https://abdiajar.com'};
  const request=new Request('https://127.0.0.1:3001/api/auth/login',{method:'POST',headers,body:'{}'});
  const publicRequest=runtimeRequest(request);
  assert.equal(publicRequest.url,'https://abdiajar.com/api/auth/login');
  assert.equal(await publicRequest.text(),'{}');
  const invalid=runtimeRequest(new Request('https://127.0.0.1:3001/api/auth/login',{method:'POST',headers:{...headers,host:'evil.example'},body:'{}'}));
  assert.equal(invalid.url,'https://127.0.0.1:3001/api/auth/login');
 }finally{if(previous===undefined)delete process.env.APP_ORIGIN;else process.env.APP_ORIGIN=previous;}
});

test('MySQL migrations are repeatable and failed batches roll back both business and audit records',integration,async t=>{
 const f=await mysqlFixture(t);assert.deepEqual(await migrateMysql(f.DB),[]);
 await f.DB.migration(async connection=>{const [[row]]=await connection.query("SELECT count(*) AS n FROM information_schema.triggers WHERE trigger_schema=DATABASE()");assert.equal(row.n,f.DB.guardMode==='application'?0:16);if(f.DB.guardMode==='application'){const [grants]=await connection.query('SHOW GRANTS FOR CURRENT_USER');assert.ok(!JSON.stringify(grants).includes('TRIGGER'));}});
 assert.equal(await f.DB.prepare('SELECT count(*) AS n FROM courses').first('n'),6);
 const before=await f.DB.prepare('SELECT count(*) AS n FROM students').first('n');
 await assert.rejects(f.DB.batch([f.DB.prepare("INSERT INTO students(id,name,grade,created_at) VALUES('rollback','Transient','6 SD',?)").bind(new Date().toISOString()),f.DB.prepare("INSERT INTO students(id,name,grade,created_at) VALUES('rollback','Duplicate','6 SD',?)").bind(new Date().toISOString())]));
 assert.equal(await f.DB.prepare('SELECT count(*) AS n FROM students').first('n'),before);
 const beforeAudit=await f.DB.prepare('SELECT count(*) AS n FROM audit_log').first('n');
 const r=await f.request('admin','students/'+f.student,'PATCH',{name:'Stale',grade:'6 SD',studentEmail:'kid@example.test',active:true,revision:999});assert.equal(r.status,409);
 assert.equal(await f.DB.prepare('SELECT count(*) AS n FROM audit_log').first('n'),beforeAudit);
 const originalMode=f.DB.guardMode;
 try{f.DB.guardMode=originalMode==='application'?'triggers':'application';await assert.rejects(migrateMysql(f.DB),/MYSQL_GUARDS differs/);}finally{f.DB.guardMode=originalMode;}
});

test('MySQL protects fee ownership, immutable payouts, package limits and concurrent schedules without relying on API prechecks',integration,async t=>{
 const f=await mysqlFixture(t),classId=await f.createLegacyClass({courseId:'math',name:'Guarded class',teacherId:f.teacher,kind:'group',capacity:2,feeRate:60000});
 const enrollment=await f.create('classes/'+classId+'/enroll',{studentId:f.student,packageChoice:'4',rate:75000});
 const meeting=await f.create('classes/'+classId+'/meetings',{date:'2099-10-01',time:'10:00',duration:60,mode:'Daring'});
 assert.equal(await f.DB.prepare('SELECT scheduled_teacher_id FROM class_meetings WHERE id=?').bind(meeting).first('scheduled_teacher_id'),f.teacher);
 await assert.rejects(f.DB.prepare('UPDATE class_meetings SET scheduled_teacher_id=? WHERE id=?').bind(f.backup,meeting).run(),/Scheduled teacher is immutable/);
 await assert.rejects(f.DB.prepare("INSERT INTO members(id,email,name,role,active,created_at) VALUES('invalid-role','invalid@example.test','Invalid','parent',0,?)").bind(new Date().toISOString()).run(),/Unsupported account role/);
 await assert.rejects(f.DB.prepare("INSERT INTO teaching_attendance(id,meeting_id,teacher_id,fee_rate,submitted_at) VALUES('wrong-fee',?,?,60000,?)").bind(meeting,f.backup,new Date().toISOString()).run(),/Fee attendance is not eligible/);
 await f.DB.prepare("INSERT INTO teaching_attendance(id,meeting_id,teacher_id,fee_rate,status,submitted_at) VALUES('approved-fee',?,?,60000,'approved',?)").bind(meeting,f.teacher,new Date().toISOString()).run();
 await assert.rejects(f.DB.prepare('UPDATE class_meetings SET teacher_id=? WHERE id=?').bind(f.backup,meeting).run(),/Claimed meeting assignment is immutable/);
 await assert.rejects(f.DB.prepare("UPDATE teaching_attendance SET fee_rate=70000 WHERE id='approved-fee'").run(),/Approved fee is immutable/);
 const batch='guarded-payout';
 await f.DB.prepare("INSERT INTO payroll_batches(id,teacher_id,period_start,period_end,due,total,created_by,created_at) VALUES(?,?,'2099-10-01','2099-10-31','2099-10-31',60000,'owner-member',?)").bind(batch,f.teacher,new Date().toISOString()).run();
 await assert.rejects(f.DB.prepare("INSERT INTO payroll_items(batch_id,attendance_id,fee_rate) VALUES(?,'approved-fee',70000)").bind(batch).run(),/Fee attendance is not eligible/);
 await f.DB.prepare("INSERT INTO payroll_items(batch_id,attendance_id,fee_rate) VALUES(?,'approved-fee',60000)").bind(batch).run();
 await f.DB.prepare("UPDATE payroll_batches SET status='paid' WHERE id=?").bind(batch).run();
 await assert.rejects(f.DB.prepare('UPDATE payroll_batches SET total=70000 WHERE id=?').bind(batch).run(),/Paid payroll is immutable/);
 assert.equal(await f.DB.prepare('SELECT total FROM payroll_batches WHERE id=?').bind(batch).first('total'),60000);
 await assert.rejects(f.DB.prepare('UPDATE enrollments SET total=0 WHERE id=?').bind(enrollment).run());
 const make=id=>f.DB.prepare("INSERT INTO class_meetings(id,class_id,teacher_id,date,time,duration,mode,created_by,created_at) VALUES(?,?,?,'2099-10-02','10:00',60,'Daring','owner-member',?)").bind(id,classId,f.teacher,new Date().toISOString()).run();
 const attempts=await Promise.allSettled([make('race-meeting-a'),make('race-meeting-b')]);
 assert.equal(attempts.filter(r=>r.status==='fulfilled').length,1);assert.match(attempts.find(r=>r.status==='rejected').reason.message,/Teacher schedule collision/);
 assert.equal(await f.DB.prepare("SELECT count(*) AS n FROM class_meetings WHERE date='2099-10-02'").first('n'),1);
 for(const date of ['2099-10-03','2099-10-04','2099-10-05'])await f.create('classes/'+classId+'/meetings',{date,time:'10:00',duration:60,mode:'Daring'});
 const audit=f.DB.prepare("INSERT INTO audit_log(id,member_id,action,entity_id,description,created_at) VALUES('overflow-audit','owner-member','test','overflow-session','Must roll back',?)").bind(new Date().toISOString());
 await assert.rejects(f.DB.batch([
  f.DB.prepare("INSERT INTO sessions(id,enrollment_id,date,time,duration,mode,created_by,created_at) VALUES('overflow-session',?,'2099-10-06','10:00',60,'Daring','owner-member',?)").bind(enrollment,new Date().toISOString()),audit
 ]),/Package capacity exceeded/);
 assert.equal(await f.DB.prepare("SELECT count(*) AS n FROM class_meetings WHERE id='legacy-overflow-session'").first('n'),0);
 assert.equal(await f.DB.prepare("SELECT count(*) AS n FROM audit_log WHERE id='overflow-audit'").first('n'),0);
 const backupClass=await f.createLegacyClass({courseId:'math',name:'Other tutor',teacherId:f.backup,kind:'private',capacity:1,feeRate:60000});
 const backupEnrollment=await f.create('classes/'+backupClass+'/enroll',{studentId:f.student,packageChoice:'4',rate:75000});
 await assert.rejects(f.DB.batch([
  f.DB.prepare("INSERT INTO class_meetings(id,class_id,teacher_id,date,time,duration,mode,created_by,created_at) VALUES('student-collision',?,?,'2099-10-03','10:30',60,'Daring','owner-member',?)").bind(backupClass,f.backup,new Date().toISOString()),
  f.DB.prepare("INSERT INTO sessions(id,enrollment_id,class_meeting_id,date,time,duration,mode,created_by,created_at) VALUES('student-collision-session',?,'student-collision','2099-10-03','10:30',60,'Daring','owner-member',?)").bind(backupEnrollment,new Date().toISOString())
 ]),/Student schedule collision/);
 assert.equal(await f.DB.prepare("SELECT count(*) AS n FROM class_meetings WHERE id='student-collision'").first('n'),0);
});

test('MySQL group backup attendance, daily reports, manual bills and tutor payout work with correct ownership',integration,async t=>{
 const f=await mysqlFixture(t),classId=await f.createLegacyClass({courseId:'math',name:'Grup A',teacherId:f.teacher,kind:'group',capacity:2,feeRate:60000});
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
 assert.equal((await f.request('student','attempts/'+attempt.id+'/submit','POST',{revision:1})).data.code,'incomplete_exam');
 await f.DB.prepare('UPDATE attempts SET deadline=? WHERE id=?').bind(Date.now()-1,attempt.id).run();
 r=await f.request('student','attempts/'+attempt.id+'/submit','POST',{revision:1});assert.equal(r.status,200,JSON.stringify(r.data));assert.equal(r.data.attempt.score,10);assert.equal(r.data.attempt.correct,3);
 assert.equal((await f.request('other','results/'+attempt.id)).status,403);
});

test('Concurrent MySQL admissions cannot exceed one available class slot',integration,async t=>{
 const f=await mysqlFixture(t),classId=await f.createLegacyClass({courseId:'math',name:'Privat satu tempat',teacherId:f.teacher,kind:'private',capacity:1,feeRate:60000});
 const results=await Promise.all([f.student,f.other].map(studentId=>f.request('admin','classes/'+classId+'/enroll','POST',{studentId,total:4,rate:50000})));
 assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
 assert.equal(await f.DB.prepare("SELECT count(*) AS n FROM enrollments WHERE class_id=? AND status='active'").bind(classId).first('n'),1);
});


test('MySQL fixed class plans create equal group totals and all sessions atomically',integration,async t=>{
 const f=await mysqlFixture(t),meetings=Array.from({length:6},(_,i)=>({date:'2099-09-'+String(i+1).padStart(2,'0'),time:'10:00',duration:60,mode:'Daring'}));
 const id=await f.create('classes',{courseId:'math',name:'Grup Raka dan Aisyah',teacherId:f.teacher,kind:'group',capacity:2,feeRate:65000,meetingTotal:6,studentIds:[f.student,f.other],meetings});
 const rows=(await f.DB.prepare('SELECT total FROM enrollments WHERE class_id=?').bind(id).all()).results;assert.deepEqual(rows.map(r=>r.total),[6,6]);
 const third=await f.create('students',{name:'Nadia Putri',grade:'6 SD',school:'SD Harapan'}),joined=await f.request('admin','classes/'+id+'/enroll','POST',{id:crypto.randomUUID(),studentId:third,rate:0});assert.equal(joined.status,200,JSON.stringify(joined.data));assert.equal((await f.DB.prepare('SELECT capacity FROM tutoring_classes WHERE id=?').bind(id).first()).capacity,3);
 assert.equal((await f.DB.prepare('SELECT count(*) AS n FROM class_meetings WHERE class_id=?').bind(id).first()).n,6);
 const first=(await f.request('admin','classes/'+id+'/meeting-history')).data.meetings[0];
 assert.equal((await f.request('admin','meetings/'+first.id,'PATCH',{action:'edit',...meetings[0],date:'2099-10-01',revision:0})).status,200);
 assert.equal((await f.request('admin','classes/'+id+'/complete-plan','POST',{meetings,revision:0})).status,409);
 const bad=await f.request('admin','classes','POST',{courseId:'math',name:'Bentrok',teacherId:f.teacher,kind:'group',capacity:2,feeRate:65000,meetingTotal:6,studentIds:[f.student,f.other],meetings});assert.equal(bad.status,409);
 assert.equal((await f.DB.prepare("SELECT count(*) AS n FROM tutoring_classes WHERE name='Bentrok'").first()).n,0);
});

test('MySQL accepts a class without times and fills meeting slots one by one',integration,async t=>{
 const f=await mysqlFixture(t),id=await f.create('classes',{courseId:'math',name:'Privat Nadia',teacherId:f.teacher,kind:'private',feeRate:65000,meetingTotal:2,studentIds:[f.student],meetings:[]});
 assert.equal((await f.DB.prepare('SELECT count(*) AS n FROM class_meetings WHERE class_id=?').bind(id).first()).n,0);
 const first=await f.request('admin','classes/'+id+'/complete-plan','POST',{meetings:[{date:'2099-11-01',time:'10:00',duration:60,mode:'Daring'}],revision:0});assert.equal(first.status,200,JSON.stringify(first.data));
 const second=await f.request('admin','classes/'+id+'/complete-plan','POST',{meetings:[{date:'2099-11-02',time:'10:00',duration:60,mode:'Daring'}],revision:1});assert.equal(second.status,200,JSON.stringify(second.data));
 assert.equal((await f.DB.prepare('SELECT count(*) AS n FROM class_meetings WHERE class_id=?').bind(id).first()).n,2);
});


test('MySQL student creation atomically links profile, login ID and WhatsApp without an email',integration,async t=>{
 const f=await mysqlFixture(t),id=crypto.randomUUID(),body={id,createAccount:true,name:'Nadia Rahma',grade:'6 SD',school:'SD Harapan',loginId:'nadia.rahma',phone:'0812 3456 7890'};
 const result=await f.request('admin','students','POST',body);assert.equal(result.status,200,JSON.stringify(result.data));const member=await f.DB.prepare('SELECT * FROM members WHERE id=?').bind(result.data.memberId).first(),student=await f.DB.prepare('SELECT * FROM students WHERE id=?').bind(id).first();assert.equal(student.student_email,member.email);assert.equal(member.phone,'081234567890');assert.equal(member.contact_email,null);
 assert.equal((await f.request('admin','students','POST',body)).data.memberId,member.id);
 const failed=crypto.randomUUID();assert.equal((await f.request('admin','students','POST',{...body,id:failed})).status,409);assert.equal(await f.DB.prepare('SELECT id FROM members WHERE id=?').bind('student-'+failed).first(),null);
 const activation=await f.request('admin','auth/issue-link','POST',{memberId:member.id});assert.equal(activation.status,200);assert.equal(activation.data.purpose,'activate');assert.equal(activation.data.loginId,'nadia.rahma');
 const contact=await f.request('admin','students/'+id+'/contact','PATCH',{phone:'0813 9876 5432'});assert.equal(contact.status,200,JSON.stringify(contact.data));assert.equal((await f.DB.prepare('SELECT phone FROM members WHERE id=?').bind(member.id).first()).phone,'081398765432');assert.equal(contact.data.memberId,member.id);
});
