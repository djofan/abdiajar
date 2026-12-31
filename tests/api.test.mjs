import {test} from 'node:test';
import assert from 'node:assert/strict';
import {LocalD1} from './db-fixture.mjs';
import {digest} from '../server/auth.mjs';
import {randomBytes,createHash} from 'node:crypto';
import {handleApi} from '../server/api.mjs';
import {QUESTION_BANK} from '../server/questions.mjs';
import {validDate,validateAnswers,grade} from '../server/domain.mjs';
import {fixture,identity} from './api-fixture.mjs';
const future='2099-05-15';
test('Authentication, role checks, student isolation, and student goal permissions',async t=>{const f=await fixture();t.after(()=>f.DB.close());assert.equal((await f.request(null,'bootstrap')).status,401);assert.equal((await f.request('student','members','POST',{name:'X'})).status,403);const p=await f.request('student','bootstrap');assert.equal(p.data.students.length,1);assert.equal(p.data.students[0].id,f.student);assert.equal((await f.request('student','bootstrap?student='+f.other)).status,403);assert.equal((await f.request('student','students/'+f.student,'PATCH',{goal:5,revision:0})).status,200);assert.equal((await f.request('student','students/'+f.student,'PATCH',{goal:9,revision:0})).status,409);const teacher=await f.request('teacher','bootstrap');assert.equal(teacher.data.students.length,1);assert.equal((await f.request('teacher','sessions','POST',{enrollmentId:f.otherEnrollment,date:future,time:'10:00',duration:60,mode:'Daring'})).status,403);});

test('A student account owns one active profile and cannot select or start a tryout for another pupil',async t=>{
 const f=await fixture();t.after(()=>f.DB.close());const own=(await f.request('student','bootstrap')).data;
 assert.equal(own.user.role,'student');assert.equal(own.students.length,1);assert.equal(own.selected.id,f.student);
 assert.equal((await f.request('student','bootstrap?student='+f.other)).status,403);
 assert.equal((await f.request('student','attempts','POST',{studentId:f.other,type:'literasi'})).status,403);
 assert.equal((await f.request('student','students/'+f.other,'PATCH',{goal:2,revision:0})).status,403);
});

test('Two students see only their own profiles, attendance, reports, invoices and results across all access paths',async t=>{
 const f=await fixture();t.after(()=>f.DB.close());
 assert.equal((await f.request('admin','students/'+f.other,'PATCH',{name:'Murid B',grade:'5 SD',school:'Sekolah B',studentEmail:identity.other[1],active:true,revision:0})).status,200);
 const sibling=await f.create('students',{name:'Adik A',grade:'4 SD',studentEmail:'adik-a@example.test'});
 for(const [enrollment,teacher,label] of [[f.enrollment,'teacher','FAMILY-A-REPORT'],[f.otherEnrollment,'teacher2','FAMILY-B-REPORT']]){
  const sid=await f.create('sessions',{enrollmentId:enrollment,date:future,time:'11:00',duration:60,mode:'Daring'});f.DB.db.prepare("UPDATE sessions SET date='2020-01-01' WHERE id=?").run(sid);
  assert.equal((await f.request(teacher,'sessions/'+sid,'PATCH',{action:'complete',attendance:'present',topic:label,progress:label+' progress',revision:0})).status,200);
 }
 const invoiceA=await f.create('invoices',{enrollmentId:f.enrollment,title:'FAMILY-A-INVOICE',quantity:2,due:future,period:'Paket'});
 const invoiceB=await f.create('invoices',{enrollmentId:f.otherEnrollment,title:'FAMILY-B-INVOICE',quantity:2,due:future,period:'Paket'});
 const familyA=(await f.request('student','bootstrap?student='+f.student)).data,familyB=(await f.request('other','bootstrap')).data;
 assert.deepEqual(new Set(familyA.students.map(s=>s.id)),new Set([f.student]));assert.deepEqual(familyB.students.map(s=>s.id),[f.other]);
 assert.equal(familyA.sessions[0].report_topic,'FAMILY-A-REPORT');assert.equal(familyB.sessions[0].report_topic,'FAMILY-B-REPORT');assert.equal(familyA.invoices[0].id,invoiceA);assert.equal(familyB.invoices[0].id,invoiceB);
 assert.equal(JSON.stringify(familyA).includes('FAMILY-B-'),false);assert.equal(JSON.stringify(familyB).includes('FAMILY-A-'),false);
 assert.equal((await f.request('student','bootstrap?student='+f.other)).status,403);assert.equal((await f.request('other','bootstrap?student='+f.student)).status,403);
 assert.equal((await f.request('student','bootstrap?student='+sibling)).status,403);
 assert.equal((await f.request('student','students/'+f.other,'PATCH',{goal:4,revision:1})).status,403);
 assert.equal((await f.request('student','invoices/'+invoiceB,'PATCH',{action:'confirm',method:'Transfer bank',reference:'forged',revision:0})).status,403);
 assert.equal((await f.request('other','invoices/'+invoiceA,'PATCH',{action:'confirm',method:'Transfer bank',reference:'forged',revision:0})).status,403);
 assert.equal((await f.request('student','requests','POST',{enrollmentId:f.otherEnrollment,date:future,time:'15:00',duration:60,mode:'Daring',reason:'forged'})).status,403);
 assert.equal((await f.request('student','attempts','POST',{studentId:f.other,type:'literasi'})).status,403);
 const exam=(await f.request('other','attempts','POST',{studentId:f.other,type:'literasi'})).data.attempt;
 f.DB.db.prepare('UPDATE attempts SET deadline=? WHERE id=?').run(Date.now()-1,exam.id);
 const result=(await f.request('other','attempts/'+exam.id+'/submit','POST',{revision:exam.revision})).data.attempt;
 assert.equal((await f.request('student','results/'+result.id)).status,403);assert.equal((await f.request('other','results/'+result.id)).status,200);
});

test('Duplicate active student links are rejected on create, edit and reactivation',async t=>{
 const f=await fixture();t.after(()=>f.DB.close());
 const before=f.DB.db.prepare('SELECT count(*) AS n FROM students').get().n;
 const duplicate=await f.request('admin','students','POST',{name:'Duplicate',grade:'6 SD',studentEmail:'KID@example.test'});
 assert.equal(duplicate.status,409);assert.equal(duplicate.data.code,'student_account_in_use');assert.equal(f.DB.db.prepare('SELECT count(*) AS n FROM students').get().n,before);
 const edit={name:'Murid B',grade:'5 SD',school:'',studentEmail:identity.student[1],revision:0,active:true};
 assert.equal((await f.request('admin','students/'+f.other,'PATCH',edit)).status,409);assert.equal(f.DB.db.prepare('SELECT student_email FROM students WHERE id=?').get(f.other).student_email,identity.other[1]);
 assert.throws(()=>f.DB.db.prepare('INSERT INTO students(id,name,grade,student_email,active,created_at) VALUES(?,?,?,?,1,?)').run('raw-duplicate','Duplicate','6 SD','KID@example.test','2026-12-01'),/UNIQUE constraint/);
 f.DB.db.prepare('UPDATE students SET active=0,student_email=? WHERE id=?').run(identity.student[1],f.other);
 assert.equal((await f.request('admin','students/'+f.other,'PATCH',edit)).status,409);
 assert.equal(f.DB.db.prepare('SELECT active FROM students WHERE id=?').get(f.other).active,0);
 const sibling=await f.create('students',{name:'Adik',grade:'4 SD',studentEmail:'adik@example.test'});
 const own=(await f.request('student','bootstrap')).data;assert.equal(own.students.length,1);assert.equal(own.students.some(s=>s.id===sibling),false);
 assert.equal((await f.request('student','bootstrap')).data.students.length,1);
});
test('Atomic schedule collision checks include teacher, support adjacent sessions, and reject stale writes',async t=>{const f=await fixture();t.after(()=>f.DB.close());const id=await f.create('sessions',{enrollmentId:f.enrollment,date:future,time:'10:00',duration:60,mode:'Daring'});assert.equal((await f.request('teacher','sessions','POST',{enrollmentId:f.enrollment,date:future,time:'10:30',duration:60,mode:'Daring'})).status,409);assert.equal((await f.request('teacher','sessions','POST',{enrollmentId:f.enrollment,date:future,time:'11:00',duration:90,mode:'Daring'})).status,200);assert.equal((await f.request('teacher','sessions/'+id,'PATCH',{action:'complete',journal:'Too early',revision:0})).status,409);assert.equal((await f.request('teacher','sessions/'+id,'PATCH',{action:'edit',date:future,time:'09:00',duration:60,mode:'Daring',revision:0})).status,200);assert.equal((await f.request('teacher','sessions/'+id,'PATCH',{action:'cancel',revision:0})).status,409);});
test('Rescheduling preserves original until approval; duplicate decisions cannot apply twice',async t=>{const f=await fixture();t.after(()=>f.DB.close());const id=await f.create('sessions',{enrollmentId:f.enrollment,date:future,time:'10:00',duration:60,mode:'Daring'});const req=await f.request('student','requests','POST',{id:crypto.randomUUID(),enrollmentId:f.enrollment,sessionId:id,date:future,time:'14:00',duration:90,mode:'Daring',reason:'Jadwal sekolah'});assert.equal(req.status,200);assert.equal(f.DB.db.prepare('SELECT time FROM sessions WHERE id=?').get(id).time,'10:00');assert.equal((await f.request('teacher','requests/'+req.data.id,'PATCH',{action:'approve'})).status,200);assert.equal(f.DB.db.prepare('SELECT time FROM sessions WHERE id=?').get(id).time,'14:00');assert.equal((await f.request('teacher','requests/'+req.data.id,'PATCH',{action:'approve'})).status,409);assert.equal(f.DB.db.prepare('SELECT count(*) n FROM sessions WHERE id=?').get(id).n,1);});
test('Changed original schedules invalidate pending reschedule requests',async t=>{const f=await fixture();t.after(()=>f.DB.close());const id=await f.create('sessions',{enrollmentId:f.enrollment,date:future,time:'10:00',duration:60,mode:'Daring'});const req=await f.request('student','requests','POST',{enrollmentId:f.enrollment,sessionId:id,date:future,time:'14:00',duration:60,mode:'Daring',reason:'Perubahan'});await f.request('teacher','sessions/'+id,'PATCH',{action:'edit',date:future,time:'09:00',duration:60,mode:'Daring',revision:0});assert.equal((await f.request('teacher','requests/'+req.data.id,'PATCH',{action:'approve'})).status,409);assert.equal(f.DB.db.prepare('SELECT time FROM sessions WHERE id=?').get(id).time,'09:00');});
test('Manual tuition payment is recorded by admin at the authoritative amount, once only',async t=>{
 const f=await fixture();t.after(()=>f.DB.close());const id=await f.create('invoices',{enrollmentId:f.enrollment,title:'Les Mei',quantity:4,rate:1,amount:1,due:future,period:'Mei'});
 assert.equal(f.DB.db.prepare('SELECT amount FROM invoices WHERE id=?').get(id).amount,300000);
 assert.equal((await f.request('admin','invoices','POST',{enrollmentId:f.enrollment,title:'Overbill',quantity:5,due:future,period:'Mei'})).status,409);
 const body={action:'record-payment',method:'Transfer bank',reference:'MANUAL-001',paidOn:'2026-12-01',revision:0};
 for(const role of ['student','teacher'])assert.equal((await f.request(role,'invoices/'+id,'PATCH',body)).status,403);
 assert.equal((await f.request('student','invoices/'+id,'PATCH',{action:'confirm',method:'Tunai',reference:'self',revision:0})).status,403);
 assert.equal((await f.request('admin','invoices/'+id,'PATCH',body)).status,200);
 assert.equal((await f.request('admin','invoices/'+id,'PATCH',body)).status,409);
 const paid=f.DB.db.prepare('SELECT * FROM invoices WHERE id=?').get(id);assert.equal(paid.status,'paid');assert.equal(paid.amount,300000);assert.equal(paid.paid_on,'2026-12-01');assert.equal(paid.method,'Transfer bank');
 assert.equal((await f.request('admin','invoices/'+id,'PATCH',{action:'void',reason:'Wrong',revision:1})).status,409);
});
test('Exam answers and deadlines are server-owned; keys stay private before submission',async t=>{const f=await fixture();t.after(()=>f.DB.close());let r=await f.request('student','attempts','POST',{studentId:f.student,type:'matematika',deadline:999999999999999});assert.equal(r.status,200);let a=r.data.attempt;assert.equal(a.questions.length,30);assert.equal('a' in a.questions[0],false);assert.equal('x' in a.questions[0],false);assert.equal(a.deadline-a.started,75*60000);assert.equal((await f.request('teacher','attempts/'+a.id)).status,403);r=await f.request('student','attempts/'+a.id,'PATCH',{answers:{0:[2],1:[3],4:[0,1,2,3]},flags:[4],current:4,revision:0,score:100});assert.equal(r.status,200);assert.equal((await f.request('student','attempts/'+a.id,'PATCH',{answers:{0:[1]},flags:[],current:0,revision:0})).status,409);assert.equal((await f.request('student','attempts/'+a.id+'/submit','POST',{revision:1})).data.code,'incomplete_exam');f.DB.db.prepare('UPDATE attempts SET deadline=? WHERE id=?').run(Date.now()-1,a.id);r=await f.request('student','attempts/'+a.id+'/submit','POST',{revision:1});assert.equal(r.data.attempt.correct,3);assert.equal(r.data.attempt.score,10);assert.equal('a' in r.data.attempt.questions[0],true);assert.equal((await f.request('student','attempts/'+a.id,'PATCH',{answers:{0:[1]},flags:[],current:0,revision:2})).data.attempt.score,10);assert.equal((await f.request('other','results/'+a.id)).status,403);});
test('Expired attempts finalize stored answers and reject late answer replacement',async t=>{const f=await fixture();t.after(()=>f.DB.close());const r=await f.request('student','attempts','POST',{studentId:f.student,type:'literasi'}),a=r.data.attempt;f.DB.db.prepare('UPDATE attempts SET answers=?,deadline=? WHERE id=?').run(JSON.stringify({0:[1]}),Date.now()-10,a.id);const late=await f.request('student','attempts/'+a.id,'PATCH',{answers:Object.fromEntries(QUESTION_BANK.literasi.map((q,i)=>[i,q.a])),flags:[],current:0,revision:0});assert.equal(late.data.attempt.status,'submitted');assert.equal(late.data.attempt.correct,1);assert.equal(late.data.attempt.score,7);});
test('CSRF, invalid dates and invalid complex choices are rejected',async t=>{const f=await fixture();t.after(()=>f.DB.close());assert.equal((await f.request('admin','students','POST',{name:'X'},'https://evil.test')).status,403);assert.throws(()=>validDate('2026-02-30'));assert.throws(()=>validateAnswers('matematika',{0:[2,3]},[],0));assert.throws(()=>validateAnswers('matematika',{4:[0,0]},[],0));assert.equal(grade('matematika',Object.fromEntries(QUESTION_BANK.matematika.map((q,i)=>[i,q.a]))).score,100);});
test('Gateway remains disabled without a key, and admin cannot disable own access',async t=>{const f=await fixture();t.after(()=>f.DB.close());assert.equal((await f.request('admin','payments/no-invoice/checkout','POST',{})).status,410);assert.equal((await f.request('admin','members/'+f.owner,'PATCH',{name:'Owner',role:'student',active:false})).status,409);});
test('Package capacity and paused classes prevent extra reservations',async t=>{const f=await fixture();t.after(()=>f.DB.close());f.DB.db.prepare('UPDATE enrollments SET total=1 WHERE id=?').run(f.enrollment);await f.create('sessions',{enrollmentId:f.enrollment,date:future,time:'09:00',duration:60,mode:'Daring'});assert.equal((await f.request('teacher','sessions','POST',{enrollmentId:f.enrollment,date:future,time:'12:00',duration:60,mode:'Daring'})).status,409);assert.equal((await f.request('admin','enrollments/'+f.enrollment,'PATCH',{teacherId:f.teacher,total:1,rate:75000,status:'paused',revision:0})).status,409);});
test('Completing a past session increments real progress once and records an audit entry',async t=>{const f=await fixture();t.after(()=>f.DB.close());const id=await f.create('sessions',{enrollmentId:f.enrollment,date:future,time:'09:00',duration:60,mode:'Daring'});f.DB.db.prepare("UPDATE sessions SET date='2020-01-01' WHERE id=?").run(id);assert.equal((await f.request('teacher','sessions/'+id,'PATCH',{action:'complete',journal:'Pecahan sudah dipahami.',revision:0})).status,200);assert.equal((await f.request('teacher','sessions/'+id,'PATCH',{action:'complete',journal:'Ulang',revision:0})).status,409);const r=await f.request('student','bootstrap');assert.equal(r.data.summary.done,1);assert.equal(r.data.enrollments[0].completed,1);assert.equal(r.data.sessions[0].journal,'Pecahan sudah dipahami.');assert.equal(f.DB.db.prepare("SELECT count(*) AS n FROM audit_log WHERE action='session.complete'").get().n,1);});
test('An attempt pins its question and answer key snapshot without leaking it',async t=>{const f=await fixture(),original=QUESTION_BANK.matematika[0].a;t.after(()=>{QUESTION_BANK.matematika[0].a=original;f.DB.close();});const start=await f.request('student','attempts','POST',{studentId:f.student,type:'matematika'});assert.equal('questions_json' in start.data.attempt,false);QUESTION_BANK.matematika[0].a=[0];await f.request('student','attempts/'+start.data.attempt.id,'PATCH',{answers:{0:[2]},flags:[],current:0,revision:0});f.DB.db.prepare('UPDATE attempts SET deadline=? WHERE id=?').run(Date.now()-1,start.data.attempt.id);const done=await f.request('student','attempts/'+start.data.attempt.id+'/submit','POST',{revision:1});assert.equal(done.data.attempt.correct,1);assert.deepEqual(done.data.attempt.questions[0].a,[2]);});

test('Attendance enforces timing, assignment, reasons, revisions, and read-only student access',async t=>{
 const f=await fixture();t.after(()=>f.DB.close());
 const sid=await f.create('sessions',{enrollmentId:f.enrollment,date:future,time:'09:00',duration:60,mode:'Daring'});
 const update=(role,body)=>f.request(role,'sessions/'+sid,'PATCH',{action:'attendance',...body});
 for(const role of ['student','teacher2'])assert.equal((await update(role,{attendance:'present',revision:0})).status,403);
 assert.equal((await update('teacher',{attendance:'present',revision:0})).status,409);
 assert.equal((await update('teacher',{attendance:'absent',attendanceNote:'Belum datang',revision:0})).status,409);
 assert.equal((await update('teacher',{attendance:'sick',revision:0})).status,400);
 assert.equal((await update('teacher',{attendance:'sick',attendanceNote:'Izin dari keluarga',revision:0})).status,200);
 assert.equal((await update('teacher',{attendance:'excused',attendanceNote:'Lain',revision:0})).status,409);
 assert.equal((await f.request('teacher','sessions/'+sid,'PATCH',{action:'edit',date:future,time:'10:00',duration:60,mode:'Daring',revision:1})).status,409);
 f.DB.db.prepare("UPDATE sessions SET date='2020-01-01' WHERE id=?").run(sid);
 assert.equal((await f.request('teacher','sessions/'+sid,'PATCH',{action:'complete',journal:'Tidak hadir',revision:1})).status,409);
 assert.equal((await update('teacher',{attendance:'late',attendanceNote:'Datang 5 menit terlambat',revision:1})).status,200);
 const s=(await f.request('student','bootstrap')).data.sessions.find(s=>s.id===sid);assert.equal(s.attendance,'late');assert.equal(s.attendance_by,f.teacher);assert.equal(s.revision,2);
 assert.equal((await f.request('other','bootstrap?student='+f.student)).status,403);
});

test('Structured daily reports finish a present session once and are visible to the linked family',async t=>{
 const f=await fixture();t.after(()=>f.DB.close());const sid=await f.create('sessions',{enrollmentId:f.enrollment,date:future,time:'09:00',duration:60,mode:'Daring'});
 const body={action:'complete',attendance:'present',topic:'Pecahan',progress:'Memahami 8 dari 10 soal.',homework:'Kerjakan 5 soal.',nextPlan:'Soal cerita',revision:0};
 assert.equal((await f.request('teacher','sessions/'+sid,'PATCH',body)).status,409);
 f.DB.db.prepare("UPDATE sessions SET date='2020-01-01' WHERE id=?").run(sid);
 assert.equal((await f.request('student','sessions/'+sid,'PATCH',body)).status,403);
 assert.equal((await f.request('teacher','sessions/'+sid,'PATCH',{...body,topic:''})).status,400);
 assert.equal((await f.request('teacher','sessions/'+sid,'PATCH',body)).status,200);
 assert.equal((await f.request('teacher','sessions/'+sid,'PATCH',body)).status,409);
 const state=(await f.request('student','bootstrap')).data,s=state.sessions.find(s=>s.id===sid);assert.equal(s.status,'done');assert.equal(s.report_topic,'Pecahan');assert.equal(s.report_progress,body.progress);assert.equal(s.report_homework,body.homework);assert.equal(s.report_next,body.nextPlan);assert.equal(s.report_by,f.teacher);assert.ok(s.report_at);assert.equal(s.attendance,'present');assert.equal(state.summary.done,1);assert.match(s.journal,/Materi: Pecahan/);
 assert.equal((await f.request('teacher','sessions/'+sid,'PATCH',{action:'attendance',attendance:'absent',attendanceNote:'Koreksi',revision:1})).status,409);
 assert.equal((await f.request('teacher','sessions/'+sid,'PATCH',{...body,action:'journal',progress:'Sudah mandiri.',revision:1})).status,200);
 assert.equal((await f.request('student','bootstrap')).data.sessions.find(s=>s.id===sid).report_progress,'Sudah mandiri.');
 assert.equal((await f.request('student','bootstrap')).data.summary.done,1);
 const nextTeacher=f.DB.db.prepare("SELECT id FROM members WHERE email='teacher2@example.test'").get().id;f.DB.db.prepare('UPDATE enrollments SET teacher_id=? WHERE id=?').run(nextTeacher,f.enrollment);const published=(await f.request('student','bootstrap')).data.sessions.find(s=>s.id===sid);assert.equal(published.teacher_name,'Kak Guru');assert.equal(published.teacher_id,f.teacher);assert.equal(published.primary_teacher_id,nextTeacher);assert.equal(published.report_author,'Kak Guru');
});

test('Legacy gateway requests cannot settle bills in manual monitoring mode, even when keys exist',async t=>{
 const f=await fixture(),previous=globalThis.fetch;t.after(()=>{globalThis.fetch=previous;f.DB.close();});let calls=0;globalThis.fetch=async()=>{calls++;throw new Error('Must not call provider');};
 f.env.MIDTRANS_SERVER_KEY='configured-but-disabled';f.env.MIDTRANS_SIGNATURE_SECRET_KEY='unused';f.env.MIDTRANS_IS_PRODUCTION='true';
 const id=await f.create('invoices',{enrollmentId:f.enrollment,title:'Manual only',quantity:2,due:future,period:'Paket'});
 for(const action of ['checkout','check'])assert.equal((await f.request('student','payments/'+id+'/'+action,'POST',{})).status,410);
 const notification=await handleApi(new Request('https://abdiajar.test/api/payments/midtrans/notification',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({order_id:'old',transaction_status:'settlement'})}),f.env);
 assert.equal(notification.status,410);assert.equal(calls,0);assert.equal(f.DB.db.prepare('SELECT status FROM invoices WHERE id=?').get(id).status,'unpaid');
 const own=(await f.request('student','bootstrap')).data;assert.equal(own.payments.mode,'manual');assert.equal(own.payments.enabled,false);
 assert.equal((await f.request('student','invoices/'+id,'PATCH',{},'https://evil.test')).status,403);
});

test('Admin can invoice a zero-rate class at an explicit student rate and payment cannot override its amount',async t=>{
 const f=await fixture();t.after(()=>f.DB.close());f.DB.db.prepare('UPDATE enrollments SET rate=0 WHERE id=?').run(f.enrollment);
 const invoice=await f.create('invoices',{enrollmentId:f.enrollment,title:'Les Raka',quantity:4,studentRate:80000,amount:1,due:'2099-01-01',period:'Januari'});
 assert.equal(f.DB.db.prepare('SELECT amount FROM invoices WHERE id=?').get(invoice).amount,320000);
 assert.equal((await f.request('teacher','invoices','POST',{enrollmentId:f.enrollment,title:'Tidak boleh',quantity:1,studentRate:1,due:'2099-01-01',period:'Januari'})).status,403);
 for(const rate of [0,-1,1.5,10000001])assert.equal((await f.request('admin','invoices','POST',{enrollmentId:f.enrollment,title:'Nominal salah',quantity:1,studentRate:rate,due:'2099-01-01',period:'Januari'})).status,400);
});
