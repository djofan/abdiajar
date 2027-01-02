import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from './api-fixture.mjs';
import {today} from '../server/domain.mjs';

async function setup(t){
 const f=await fixture();t.after(()=>f.DB.close());
 const backup=f.DB.db.prepare("SELECT id FROM members WHERE email='teacher2@example.test'").get().id;
 const classId=await f.createLegacyClass({courseId:'math',name:'Kelas dengan backup',kind:'group',capacity:2,teacherId:f.teacher,feeRate:60000});
 const enrollment=await f.create('classes/'+classId+'/enroll',{studentId:f.student,total:8,rate:75000});
 const peer=await f.create('students',{name:'Peserta grup kedua',grade:'6 SD'});await f.create('classes/'+classId+'/enroll',{studentId:peer,total:4,rate:50000});
 const meeting=await f.create('classes/'+classId+'/meetings',{date:'2099-08-15',time:'10:00',duration:60,mode:'Daring'});
 const next=await f.create('classes/'+classId+'/meetings',{date:'2099-08-15',time:'12:00',duration:60,mode:'Daring'});
 const read=async()=> (await f.request('admin','meetings/'+meeting)).data;
 const assign=async(extra={})=>f.request('admin','meetings/'+meeting,'PATCH',{action:'assign-teacher',teacherId:backup,feeRate:75000,reason:'Pengajar utama berhalangan',revision:(await read()).meeting.revision,...extra});
 return {...f,backup,classId,enrollment,peer,meeting,next,read,assign};
}
function past(f){f.DB.db.prepare("UPDATE class_meetings SET date='2020-08-15' WHERE id=?").run(f.meeting);f.DB.db.prepare("UPDATE sessions SET date='2020-08-15' WHERE class_meeting_id=?").run(f.meeting);}
async function teach(f){
 const state=(await f.request('teacher2','meetings/'+f.meeting)).data;
 for(const s of state.roster){const r=await f.request('teacher2','sessions/'+s.id,'PATCH',s.student_id===f.student?{action:'complete',attendance:'present',topic:'Pecahan dengan tutor pengganti',progress:'Memahami konsep',score:85,revision:s.revision}:{action:'attendance',attendance:'excused',attendanceNote:'Izin kegiatan sekolah',revision:s.revision});assert.equal(r.status,200,JSON.stringify(r.data));}
 const x=await f.read();return f.request('teacher2','meetings/'+f.meeting+'/teaching-attendance','POST',{confirmed:true,meetingRevision:x.meeting.revision,note:'Selesai menggantikan tutor utama'});
}

test('Admin substitutes one meeting without changing the class, pupil packages or other meetings',async t=>{
 const f=await setup(t),old=(await f.read()).meeting;assert.equal(old.scheduled_teacher_id,f.teacher);
 assert.equal((await f.assign()).status,200);
 const x=(await f.read()).meeting;assert.equal(x.teacher_id,f.backup);assert.equal(x.scheduled_teacher_id,f.teacher);assert.equal(x.fee_rate,75000);assert.equal(x.class_fee_rate,60000);assert.equal(x.assigned_by,f.owner);assert.ok(x.assigned_at);assert.equal(x.substitution_note,'Pengajar utama berhalangan');
 assert.equal(f.DB.db.prepare('SELECT teacher_id,fee_rate FROM tutoring_classes WHERE id=?').get(f.classId).teacher_id,f.teacher);
 assert.equal(f.DB.db.prepare('SELECT teacher_id,total FROM enrollments WHERE id=?').get(f.enrollment).teacher_id,f.teacher);
 assert.equal(f.DB.db.prepare('SELECT teacher_id FROM class_meetings WHERE id=?').get(f.next).teacher_id,f.teacher);
 assert.equal(f.DB.db.prepare("SELECT count(*) AS n FROM audit_log WHERE action='meeting.assign-teacher' AND entity_id=?").get(f.meeting).n,1);
});

test('Admin changes the assigned teacher for all upcoming meetings while keeping the class default',async t=>{
 const f=await setup(t),original=f.DB.db.prepare('SELECT teacher_id,revision FROM tutoring_classes WHERE id=?').get(f.classId);
 const body={teacherId:f.backup,feeRate:75000,reason:'Pengajar utama berhalangan pada seluruh sesi mendatang',revision:original.revision};
 assert.equal((await f.request('teacher','classes/'+f.classId+'/assign-future','POST',body)).status,403);
 const response=await f.request('admin','classes/'+f.classId+'/assign-future','POST',body);assert.equal(response.status,200,JSON.stringify(response.data));assert.equal(response.data.updated,2);
 const rows=f.DB.db.prepare('SELECT teacher_id,fee_override FROM class_meetings WHERE class_id=? ORDER BY time').all(f.classId);assert.deepEqual(rows.map(x=>x.teacher_id),[f.backup,f.backup]);assert.deepEqual(rows.map(x=>x.fee_override),[75000,75000]);
 assert.equal(f.DB.db.prepare('SELECT teacher_id FROM tutoring_classes WHERE id=?').get(f.classId).teacher_id,original.teacher_id);
 assert.equal((await f.request('admin','classes/'+f.classId+'/assign-future','POST',body)).status,409);
});

test('Bulk teacher change skips past meetings and rejects attendance already recorded',async t=>{
 const f=await setup(t);past(f);
 const revision=f.DB.db.prepare('SELECT revision FROM tutoring_classes WHERE id=?').get(f.classId).revision;
 const body={teacherId:f.backup,feeRate:75000,reason:'Pengajar pengganti untuk sesi mendatang',revision};
 const response=await f.request('admin','classes/'+f.classId+'/assign-future','POST',body);assert.equal(response.status,200,JSON.stringify(response.data));assert.equal(response.data.updated,1);
 assert.equal(f.DB.db.prepare('SELECT teacher_id FROM class_meetings WHERE id=?').get(f.meeting).teacher_id,f.teacher);
 const nextRevision=f.DB.db.prepare('SELECT revision FROM tutoring_classes WHERE id=?').get(f.classId).revision;
 f.DB.db.prepare("UPDATE sessions SET attendance='present' WHERE class_meeting_id=?").run(f.next);
 assert.equal((await f.request('admin','classes/'+f.classId+'/assign-future','POST',{...body,revision:nextRevision})).status,409);
});

test('Backup access covers only assigned lesson records; tuition, other sessions, goals and tryout history remain private',async t=>{
 const f=await setup(t);await f.assign();
 await f.create('invoices',{enrollmentId:f.enrollment,title:'Tagihan utama',quantity:4,due:'2099-01-01',period:'Tes'});
 const b=await f.request('teacher2','bootstrap?student='+f.student);assert.equal(b.status,200);
 assert.deepEqual(b.data.sessions.map(s=>s.class_meeting_id),[f.meeting]);assert.equal(b.data.enrollments.length,0);assert.equal(b.data.invoices.length,0);assert.equal(b.data.results.length,0);assert.equal(b.data.finance.outstanding,0);
 assert.equal(b.data.selected.student_email,null);
 assert.equal(b.data.school.classes.some(c=>c.id===f.classId),false);assert.equal(b.data.school.packages.some(e=>e.class_id===f.classId),false);
 const period='school?from=2099-08-01&to=2099-08-31',primarySchool=(await f.request('teacher',period)).data,backupSchool=(await f.request('teacher2',period)).data;
 assert.ok(primarySchool.classes.some(c=>c.id===f.classId));assert.equal(backupSchool.classes.some(c=>c.id===f.classId),false);
 assert.deepEqual(primarySchool.meetings.map(x=>x.id),[f.next]);assert.deepEqual(backupSchool.meetings.map(x=>x.id),[f.meeting]);
 assert.equal((await f.request('teacher','meetings/'+f.meeting)).status,403);
 assert.equal((await f.request('teacher2','meetings/'+f.meeting)).status,200);
 assert.equal((await f.request('teacher2','meetings/'+f.next)).status,403);
 assert.equal((await f.request('teacher2','classes/'+f.classId+'/meetings','POST',{date:'2099-08-16',time:'10:00',duration:60,mode:'Daring'})).status,403);
 assert.equal((await f.request('teacher2','students/'+f.student,'PATCH',{goal:10,revision:0})).status,403);
 const pupil=(await f.request('student','bootstrap')).data;const session=pupil.sessions.find(s=>s.class_meeting_id===f.meeting);assert.equal(session.teacher_id,f.backup);assert.equal(session.teacher_name,'Kak Kedua');assert.equal(session.scheduled_teacher_name,'Kak Guru');assert.equal(pupil.school,null);assert.equal(JSON.stringify(pupil).includes('fee_override'),false);
 const primary=(await f.request('teacher','bootstrap?student='+f.student)).data;assert.ok(primary.sessions.some(s=>s.class_meeting_id===f.meeting));
 past(f);const roster=(await f.read()).roster;
 assert.equal((await f.request('teacher','sessions/'+roster[0].id,'PATCH',{action:'attendance',attendance:'present',revision:roster[0].revision})).status,403);
 assert.equal((await f.request('teacher','meetings/'+f.meeting+'/teaching-attendance','POST',{confirmed:true,meetingRevision:1})).status,403);
 assert.equal((await f.request('teacher','meetings/'+f.meeting,'PATCH',{action:'finish',revision:1})).status,403);
});

test('Only the backup receives one class fee, including groups; approved and paid assignments cannot move to another tutor',async t=>{
 const f=await setup(t);await f.assign();past(f);const claim=await teach(f);assert.equal(claim.status,200,JSON.stringify(claim.data));
 const a=f.DB.db.prepare('SELECT * FROM teaching_attendance WHERE id=?').get(claim.data.id);assert.equal(a.teacher_id,f.backup);assert.equal(a.fee_rate,75000);
 assert.equal(f.DB.db.prepare('SELECT count(*) AS n FROM teaching_attendance WHERE meeting_id=?').get(f.meeting).n,1);
 assert.equal((await f.assign({teacherId:f.teacher})).status,409);
 assert.equal((await f.request('admin','teaching-attendance/'+a.id,'PATCH',{action:'approve',revision:0})).status,200);
 const period={from:'2020-08-01',to:'2020-08-31',due:today()};
 assert.equal((await f.request('admin','payroll','POST',{teacherId:f.teacher,...period})).status,409);
 const batch=await f.create('payroll',{teacherId:f.backup,...period});const details=(await f.request('teacher2','payroll/'+batch)).data;assert.equal(details.batch.total,75000);assert.equal(details.items.length,1);
 assert.equal((await f.request('teacher','payroll/'+batch)).status,403);
 assert.equal((await f.request('admin','payroll/'+batch,'PATCH',{action:'pay',paidOn:today(),method:'Transfer bank',reference:'FEE-BACKUP-QA',revision:0})).status,200);
 assert.equal((await f.assign({teacherId:f.teacher})).status,409);
 assert.throws(()=>f.DB.db.prepare('UPDATE class_meetings SET teacher_id=? WHERE id=?').run(f.teacher,f.meeting),/immutable/);
 const summary=(await f.request('teacher2','lesson-summary?from=2020-08-01&to=2020-08-31')).data;assert.equal(summary.rows[0].teacher_name,'Kak Kedua');assert.equal(summary.summary.meetings,1);
 assert.equal((await f.request('teacher2','bootstrap?student='+f.student)).data.sessions.find(s=>s.class_meeting_id===f.meeting).report_author,'Kak Kedua');
});

test('Assignment rejects collisions, inactive accounts, invalid fees, missing reasons and stale revisions atomically',async t=>{
 const f=await setup(t);await f.create('sessions',{enrollmentId:f.otherEnrollment,date:'2099-08-15',time:'10:30',duration:60,mode:'Daring'});
 const before=await f.read();assert.equal((await f.assign()).status,409);assert.equal((await f.read()).meeting.teacher_id,f.teacher);assert.deepEqual((await f.read()).roster.map(s=>s.revision),before.roster.map(s=>s.revision));
 const busy=f.DB.db.prepare('SELECT id FROM class_meetings WHERE teacher_id=?').get(f.backup);f.DB.db.prepare("UPDATE class_meetings SET status='cancelled' WHERE id=?").run(busy.id);
 for(const extra of [{reason:''},{feeRate:-1},{feeRate:10000001},{teacherId:'missing'}])assert.equal((await f.assign(extra)).status,400);
 f.DB.db.prepare('UPDATE members SET active=0 WHERE id=?').run(f.backup);assert.equal((await f.assign()).status,400);f.DB.db.prepare('UPDATE members SET active=1 WHERE id=?').run(f.backup);
 assert.equal((await f.assign()).status,200);assert.equal((await f.assign({teacherId:f.teacher,revision:0})).status,409);
 assert.equal((await f.request('admin','members/'+f.backup,'PATCH',{name:'Kak Kedua',role:'teacher',active:false})).status,409);
 const revision=(await f.read()).meeting.revision;assert.equal((await f.request('teacher2','meetings/'+f.meeting,'PATCH',{action:'assign-teacher',teacherId:f.teacher,feeRate:60000,reason:'Unauthorized',revision})).status,403);
 assert.equal((await f.assign({teacherId:f.teacher,feeRate:60000,reason:'Pengajar utama kembali tersedia'})).status,200);assert.equal((await f.read()).meeting.scheduled_teacher_id,f.teacher);
});

test('Legacy private meetings also use the substitute for attendance, scheduling and fee, without changing the primary package teacher',async t=>{
 const f=await fixture();t.after(()=>f.DB.close());const backup=f.DB.db.prepare("SELECT id FROM members WHERE email='teacher2@example.test'").get().id;
 const session=await f.create('sessions',{enrollmentId:f.enrollment,date:'2099-09-15',time:'10:00',duration:60,mode:'Daring'}),meeting='legacy-'+session;
 assert.equal((await f.request('admin','meetings/'+meeting,'PATCH',{action:'assign-teacher',teacherId:backup,feeRate:50000,reason:'Backup privat',revision:0})).status,200);
 const b=await f.request('teacher2','bootstrap?student='+f.student);assert.equal(b.status,200);assert.equal(b.data.sessions[0].teacher_id,backup);
 assert.equal((await f.request('teacher','sessions/'+session,'PATCH',{action:'cancel',revision:1})).status,403);
 assert.equal((await f.request('teacher2','sessions/'+session,'PATCH',{action:'edit',date:'2099-09-15',time:'11:00',duration:60,mode:'Daring',revision:1})).status,200);
 assert.equal(f.DB.db.prepare('SELECT teacher_id FROM class_meetings WHERE id=?').get(meeting).teacher_id,backup);assert.equal(f.DB.db.prepare('SELECT teacher_id FROM enrollments WHERE id=?').get(f.enrollment).teacher_id,f.teacher);
});
