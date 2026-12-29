import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from './api-fixture.mjs';
import {readFileSync} from 'node:fs';
import {today} from '../server/domain.mjs';

const future='2099-07-15',past='2020-01-15';
async function setup(t,{total=4,kind='group',fee=60000}={}){
 const f=await fixture();t.after(()=>f.DB.close());
 const classId=await f.createLegacyClass({courseId:'math',name:'Matematika Kelompok A',teacherId:f.teacher,kind,capacity:kind==='private'?1:2,feeRate:fee});
 const a=await f.create('classes/'+classId+'/enroll',{studentId:f.student,total,rate:75000});
 const b=kind==='group'?await f.create('classes/'+classId+'/enroll',{studentId:f.other,total:8,rate:55000}):null;
 return {...f,classId,a,b};
}
async function meeting(f,{time='10:00',makePast=true}={}){
 const id=await f.create('classes/'+f.classId+'/meetings',{date:future,time,duration:60,mode:'Daring',note:'Materi pecahan'});
 if(makePast){f.DB.db.prepare('UPDATE class_meetings SET date=? WHERE id=?').run(past,id);f.DB.db.prepare('UPDATE sessions SET date=? WHERE class_meeting_id=?').run(past,id);}
 return {id,...(await f.request('teacher','meetings/'+id)).data};
}
async function complete(f,s,score=80){
 const response=await f.request('teacher','sessions/'+s.id,'PATCH',{action:'complete',attendance:'present',topic:'Pecahan',progress:'Sudah memahami konsep.',homework:'Latihan 1–5',nextPlan:'Soal cerita',score,revision:s.revision});assert.equal(response.status,200,JSON.stringify(response.data));
}
async function claim(f,id,extra={}){
 const state=(await f.request('teacher','meetings/'+id)).data;
 return f.request('teacher','meetings/'+id+'/teaching-attendance','POST',{id:crypto.randomUUID(),confirmed:true,meetingRevision:state.meeting.revision,revision:state.attendance?.revision??0,note:'Selesai mengajar',...extra});
}

test('Courses contain private/group classes with independent pupil packages and a single shared meeting',async t=>{
 const f=await setup(t),x=await meeting(f,{makePast:false});assert.equal(x.roster.length,2);assert.deepEqual(x.roster.map(s=>s.enrollment_id).sort(),[f.a,f.b].sort());
 assert.equal(f.DB.db.prepare('SELECT count(*) AS n FROM class_meetings WHERE id=?').get(x.id).n,1);
 assert.equal(f.DB.db.prepare('SELECT total FROM enrollments WHERE id=?').get(f.a).total,4);assert.equal(f.DB.db.prepare('SELECT total FROM enrollments WHERE id=?').get(f.b).total,8);
 const summary=(await f.request('admin','school?from=2099-07-01&to=2099-07-31')).data.meetings.find(row=>row.id===x.id);
 assert.equal(summary.unrecorded_count,2);assert.equal(summary.present_count,0);assert.equal(summary.absent_count,0);assert.equal(summary.report_count,0);
 for(const role of ['student','other']){
  const data=(await f.request(role,'bootstrap')).data;assert.equal(data.school,null);assert.equal(data.students.length,1);assert.equal(data.sessions.filter(s=>s.class_meeting_id===x.id).length,1);assert.equal(JSON.stringify(data).includes('"fee_rate"'),false);
  assert.equal((await f.request(role,'meetings/'+x.id)).status,403);assert.equal((await f.request(role,'school')).status,403);
 }
 assert.equal((await f.request('teacher2','meetings/'+x.id)).status,403);
});

test('Group roster grows automatically while schedule collisions and stale updates preserve every row',async t=>{
 const f=await setup(t),x=await meeting(f,{makePast:false}),third=await f.create('students',{name:'Murid C',grade:'6 SD',studentEmail:'third@example.test'});
 assert.equal((await f.request('admin','classes/'+f.classId+'/enroll','POST',{studentId:third,total:12,rate:50000})).status,200);
 assert.equal(f.DB.db.prepare('SELECT capacity FROM tutoring_classes WHERE id=?').get(f.classId).capacity,3);
 const conflict=await f.request('teacher','sessions','POST',{enrollmentId:f.a,date:future,time:'12:00',duration:60,mode:'Daring'});assert.equal(conflict.status,409);
 const updated=await f.request('teacher','meetings/'+x.id,'PATCH',{action:'edit',date:future,time:'11:00',duration:60,mode:'Daring',revision:0});assert.equal(updated.status,200);
 assert.equal((await f.request('teacher','meetings/'+x.id,'PATCH',{action:'cancel',revision:0})).status,409);
 assert.deepEqual(f.DB.db.prepare('SELECT DISTINCT time FROM sessions WHERE class_meeting_id=?').all(x.id).map(s=>s.time),['11:00']);
 const otherClass=await f.createLegacyClass({courseId:'sains',name:'IPA',teacherId:f.teacher,kind:'private',feeRate:50000});await f.create('classes/'+otherClass+'/enroll',{studentId:third,total:4,rate:75000});
 assert.equal((await f.request('admin','classes/'+otherClass+'/meetings','POST',{date:future,time:'11:30',duration:60,mode:'Daring'})).status,409);
 assert.equal(f.DB.db.prepare('SELECT count(*) AS n FROM class_meetings WHERE class_id=?').get(otherClass).n,0);
 const pupilClass=await f.createLegacyClass({courseId:'sains',name:'IPA kedua',teacherId:f.DB.db.prepare("SELECT id FROM members WHERE email='teacher2@example.test'").get().id,kind:'private',feeRate:50000});await f.create('classes/'+pupilClass+'/enroll',{studentId:f.student,total:4,rate:75000});
 assert.equal((await f.request('admin','classes/'+pupilClass+'/meetings','POST',{date:future,time:'11:00',duration:60,mode:'Daring'})).status,409);
 assert.equal(f.DB.db.prepare('SELECT count(*) AS n FROM class_meetings WHERE class_id=?').get(pupilClass).n,0);
});

test('A pupil joining an existing group receives future meetings only within their own package capacity',async t=>{
 const f=await setup(t,{kind:'private'});const c=f.DB.db.prepare('SELECT * FROM tutoring_classes WHERE id=?').get(f.classId);
 assert.equal((await f.request('admin','classes/'+f.classId,'PATCH',{name:c.name,kind:'group',capacity:2,feeRate:60000,status:'active',teacherId:f.teacher,revision:c.revision})).status,200);
 await meeting(f,{time:'09:00',makePast:false});await meeting(f,{time:'11:00',makePast:false});
 const b=await f.create('classes/'+f.classId+'/enroll',{studentId:f.other,total:1,rate:50000});
 assert.equal(f.DB.db.prepare('SELECT count(*) AS n FROM sessions WHERE enrollment_id=?').get(b).n,1);
});

test('Student attendance is required for teaching checkout while reports are optional',async t=>{
 const f=await setup(t),x=await meeting(f,{makePast:false});assert.equal((await claim(f,x.id)).status,409);
 f.DB.db.prepare('UPDATE class_meetings SET date=? WHERE id=?').run(past,x.id);f.DB.db.prepare('UPDATE sessions SET date=? WHERE class_meeting_id=?').run(past,x.id);
 assert.equal((await claim(f,x.id)).status,409);
 for(const s of x.roster)assert.equal((await f.request('teacher','sessions/'+s.id,'PATCH',{action:'attendance',attendance:'present',revision:0})).status,200);
 assert.equal((await claim(f,x.id)).status,200);
 const raw=(await f.request('teacher','meetings/'+x.id)).data;
 assert.ok(raw.roster.every(s=>s.status==='done'&&s.report_at===null));
 assert.equal(f.DB.db.prepare("SELECT count(*) AS n FROM sessions WHERE class_meeting_id=? AND status='done'").get(x.id).n,x.roster.length);
 assert.equal(f.DB.db.prepare('SELECT count(*) AS n FROM teaching_attendance').get().n,1);
 assert.equal((await f.request('admin','meetings/'+x.id+'/teaching-attendance','POST',{confirmed:true,meetingRevision:0})).status,403);
 assert.equal((await claim(f,x.id,{confirmed:false})).status,400);
 assert.equal((await claim(f,x.id)).status,409);
 const a=f.DB.db.prepare('SELECT * FROM teaching_attendance').get();assert.equal(a.status,'pending');assert.equal(a.fee_rate,60000);
 assert.equal(f.DB.db.prepare('SELECT count(*) AS n FROM teaching_attendance').get().n,1);
 const lesson=raw.roster[0];assert.equal((await f.request('teacher','sessions/'+lesson.id,'PATCH',{action:'journal',topic:'Pecahan',progress:'Sudah paham',revision:lesson.revision})).status,200);
 assert.equal(f.DB.db.prepare('SELECT count(*) AS n FROM sessions WHERE class_meeting_id=? AND report_at IS NOT NULL').get(x.id).n,1);
});

test('Only a completed present pupil consumes a session; an excused pupil keeps their remaining sessions',async t=>{
 const f=await setup(t),x=await meeting(f),a=x.roster.find(s=>s.enrollment_id===f.a),b=x.roster.find(s=>s.enrollment_id===f.b);await complete(f,a,90);
 assert.equal((await f.request('teacher','sessions/'+b.id,'PATCH',{action:'attendance',attendance:'excused',attendanceNote:'Izin kegiatan sekolah',revision:0})).status,200);
 assert.equal((await claim(f,x.id)).status,200);
 const data=(await f.request('admin','school?from=2020-01-01&to=2020-01-31')).data;
 assert.equal(data.packages.find(e=>e.id===f.a).completed,1);assert.equal(data.packages.find(e=>e.id===f.b).completed,0);
 const summary=data.meetings.find(row=>row.id===x.id);assert.equal(summary.present_count,1);assert.equal(summary.absent_count,1);assert.equal(summary.unrecorded_count,0);assert.equal(summary.report_count,1);
 assert.equal(data.packages.find(e=>e.id===f.b).reserved,0);assert.ok(f.DB.db.prepare('SELECT closed_at FROM sessions WHERE id=?').get(b.id).closed_at);
 assert.equal((await f.request('teacher','sessions/'+b.id,'PATCH',{action:'attendance',attendance:'present',revision:2})).status,409);
 const report=(await f.request('student','lesson-summary?from=2020-01-01&to=2020-01-31')).data;assert.equal(report.summary.meetings,1);assert.equal(report.summary.average,90);assert.equal(report.rows[0].student_id,f.student);
 assert.equal((await f.request('student','lesson-summary?from=2020-01-01&to=2020-01-31&student='+f.other)).status,403);
});

test('Approved fee is snapshotted once per class meeting, reviewed by admin, and can be paid only once',async t=>{
 const f=await setup(t),x=await meeting(f);for(const s of x.roster)await complete(f,s);const claimed=await claim(f,x.id);assert.equal(claimed.status,200);
 const id=claimed.data.id;assert.equal((await f.request('teacher','teaching-attendance/'+id,'PATCH',{action:'approve',revision:0})).status,403);
 assert.equal((await f.request('admin','payroll','POST',{teacherId:f.teacher,from:'2020-01-01',to:'2020-01-31',due:today()})).status,409);
 const c=f.DB.db.prepare('SELECT * FROM tutoring_classes WHERE id=?').get(f.classId);
 assert.equal((await f.request('admin','classes/'+f.classId,'PATCH',{name:c.name,kind:'group',capacity:2,feeRate:90000,status:'active',teacherId:f.teacher,revision:c.revision})).status,200);
 assert.equal(f.DB.db.prepare('SELECT fee_rate FROM teaching_attendance WHERE id=?').get(id).fee_rate,60000);
 assert.equal((await f.request('admin','teaching-attendance/'+id,'PATCH',{action:'approve',revision:0})).status,200);
 const batch=await f.create('payroll',{teacherId:f.teacher,from:'2020-01-01',to:'2020-01-31',due:today(),total:1});
 const details=(await f.request('teacher','payroll/'+batch)).data;assert.equal(details.items.length,1);assert.equal(details.batch.total,60000);
 assert.equal((await f.request('teacher2','payroll/'+batch)).status,403);assert.equal((await f.request('student','payroll/'+batch)).status,403);
 assert.equal((await f.request('admin','payroll','POST',{teacherId:f.teacher,from:'2020-01-01',to:'2020-01-31',due:today()})).status,409);
 const body={action:'pay',paidOn:today(),method:'Transfer bank',reference:'FEE-MANUAL-01',revision:0,amount:1};
 assert.equal((await f.request('teacher','payroll/'+batch,'PATCH',body)).status,403);assert.equal((await f.request('admin','payroll/'+batch,'PATCH',body)).status,200);
 assert.equal((await f.request('admin','payroll/'+batch,'PATCH',body)).status,409);assert.equal((await f.request('admin','payroll/'+batch,'PATCH',{action:'void',reason:'No',revision:1})).status,409);
 assert.equal(f.DB.db.prepare('SELECT total,status FROM payroll_batches WHERE id=?').get(batch).total,60000);
 assert.throws(()=>f.DB.db.prepare('UPDATE teaching_attendance SET fee_rate=1 WHERE id=?').run(id),/immutable/);
});

test('Voiding a draft preserves its history and releases fee lines for a corrected period',async t=>{
 const f=await setup(t),x=await meeting(f);for(const s of x.roster)await complete(f,s);const id=(await claim(f,x.id)).data.id;
 await f.request('admin','teaching-attendance/'+id,'PATCH',{action:'approve',revision:0});const args={teacherId:f.teacher,from:'2020-01-01',to:'2020-01-31',due:today()};const first=await f.create('payroll',args);
 assert.equal((await f.request('admin','payroll/'+first,'PATCH',{action:'void',reason:'Koreksi periode',revision:0})).status,200);
 const second=await f.create('payroll',args);assert.notEqual(first,second);assert.equal(f.DB.db.prepare('SELECT voided FROM payroll_items WHERE batch_id=?').get(first).voided,1);assert.equal(f.DB.db.prepare('SELECT count(*) AS n FROM payroll_items WHERE attendance_id=? AND voided=0').get(id).n,1);
});

test('A rejected teaching attendance can be corrected by its own tutor and reviewed again',async t=>{
 const f=await setup(t),x=await meeting(f);for(const s of x.roster)await complete(f,s);const id=(await claim(f,x.id)).data.id;
 assert.equal((await f.request('admin','teaching-attendance/'+id,'PATCH',{action:'reject',note:'Lengkapi keterangan',revision:0})).status,200);
 const retry=await claim(f,x.id,{note:'Sudah dilengkapi'});assert.equal(retry.status,200);assert.equal(retry.data.id,id);assert.equal(f.DB.db.prepare('SELECT count(*) AS n FROM teaching_attendance').get().n,1);
 assert.equal((await f.request('admin','teaching-attendance/'+id,'PATCH',{action:'approve',revision:0})).status,409);
 assert.equal((await f.request('admin','teaching-attendance/'+id,'PATCH',{action:'approve',revision:2})).status,200);
});

test('Renewal starts a new package cycle without resetting historical lessons, reports or bills',async t=>{
 const f=await setup(t,{total:1,kind:'private'}),x=await meeting(f);await complete(f,x.roster[0]);
 const bill=await f.create('invoices',{enrollmentId:f.a,title:'Paket lama',quantity:1,due:future,period:'Siklus 1'});
 const old=f.DB.db.prepare('SELECT * FROM enrollments WHERE id=?').get(f.a),next=await f.create('enrollments/'+f.a+'/renew',{total:4,rate:85000,revision:old.revision});
 assert.equal(f.DB.db.prepare('SELECT cycle,total FROM enrollments WHERE id=?').get(next).cycle,2);assert.equal(f.DB.db.prepare('SELECT status FROM enrollments WHERE id=?').get(f.a).status,'paused');
 assert.equal(f.DB.db.prepare('SELECT enrollment_id FROM invoices WHERE id=?').get(bill).enrollment_id,f.a);assert.equal(f.DB.db.prepare('SELECT enrollment_id FROM sessions WHERE id=?').get(x.roster[0].id).enrollment_id,f.a);
 assert.equal(f.DB.db.prepare('SELECT status FROM tutoring_classes WHERE id=?').get(f.classId).status,'active');
 assert.equal((await f.request('admin','enrollments/'+f.a+'/renew','POST',{total:4,rate:85000,revision:old.revision})).status,409);
});


test('Editing a package preserves billed rates and cannot shrink below reserved or invoiced sessions',async t=>{
 const f=await setup(t),bill=await f.create('invoices',{enrollmentId:f.a,title:'Paket awal',quantity:4,due:future,period:'Paket'});
 let e=f.DB.db.prepare('SELECT * FROM enrollments WHERE id=?').get(f.a);
 assert.equal((await f.request('admin','packages/'+f.a,'PATCH',{total:3,rate:80000,revision:e.revision})).status,409);
 assert.equal((await f.request('teacher','packages/'+f.a,'PATCH',{total:8,rate:80000,revision:e.revision})).status,403);
 assert.equal((await f.request('admin','packages/'+f.a,'PATCH',{total:8,rate:80000,revision:e.revision})).status,200);
 assert.equal(f.DB.db.prepare('SELECT rate,amount FROM invoices WHERE id=?').get(bill).amount,300000);
 assert.equal(f.DB.db.prepare('SELECT total,rate FROM enrollments WHERE id=?').get(f.a).rate,80000);
});

test('Pausing and reactivating a class updates its open packages without erasing completed history',async t=>{
 const f=await setup(t);let c=f.DB.db.prepare('SELECT * FROM tutoring_classes WHERE id=?').get(f.classId);
 const body={name:c.name,teacherId:c.teacher_id,kind:'group',capacity:2,feeRate:c.fee_rate,status:'paused',revision:c.revision};
 assert.equal((await f.request('admin','classes/'+c.id,'PATCH',body)).status,200);assert.equal(f.DB.db.prepare("SELECT count(*) AS n FROM enrollments WHERE class_id=? AND status='paused'").get(c.id).n,2);
 c=f.DB.db.prepare('SELECT * FROM tutoring_classes WHERE id=?').get(c.id);
 assert.equal((await f.request('admin','classes/'+c.id,'PATCH',{...body,status:'active',revision:c.revision})).status,200);assert.equal(f.DB.db.prepare("SELECT count(*) AS n FROM enrollments WHERE class_id=? AND status='active'").get(c.id).n,2);
});


test('Legacy payment dates use WIB while explicit backdated manual receipt dates remain unchanged',async t=>{
 const f=await setup(t),legacy=await f.create('invoices',{enrollmentId:f.a,title:'Legacy',quantity:1,due:future,period:'Old'}),manual=await f.create('invoices',{enrollmentId:f.a,title:'Manual',quantity:1,due:future,period:'New'});
 f.DB.db.prepare("UPDATE invoices SET status='paid',paid_at='2026-12-02T18:30:00.000Z',paid_on='2026-12-02' WHERE id=?").run(legacy);
 await f.request('admin','invoices/'+manual,'PATCH',{action:'record-payment',paidOn:'2026-12-01',method:'Tunai',reference:'Backdated receipt',revision:0});
 f.DB.db.prepare("UPDATE invoices SET paid_at='2026-12-01T18:30:00.000Z' WHERE id=?").run(manual);
 f.DB.db.exec(readFileSync(new URL('../drizzle/0008_correct_legacy_payment_dates.sql',import.meta.url),'utf8'));
 assert.equal(f.DB.db.prepare('SELECT paid_on FROM invoices WHERE id=?').get(legacy).paid_on,'2026-12-03');assert.equal(f.DB.db.prepare('SELECT paid_on FROM invoices WHERE id=?').get(manual).paid_on,'2026-12-01');
});
