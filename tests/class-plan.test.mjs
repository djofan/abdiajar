import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from './api-fixture.mjs';
const schedules=n=>Array.from({length:n},(_,i)=>({date:'2099-09-'+String(i+1).padStart(2,'0'),time:'10:00',duration:60,mode:'Daring'}));
async function setup(t){const f=await fixture();t.after(()=>f.DB.close());return f;}
const body=(f,extra={})=>({id:crypto.randomUUID(),courseId:'math',name:'Matematika Raka dan Aisyah',kind:'group',capacity:2,teacherId:f.teacher,feeRate:60000,meetingTotal:6,meetings:schedules(6),studentIds:[f.student,f.other],...extra});

test('Admin creates a group with a fixed count, all schedules and equal pupil totals atomically',async t=>{
 const f=await setup(t),b=body(f),r=await f.request('admin','classes','POST',b);assert.equal(r.status,200,JSON.stringify(r.data));
 const cls=f.DB.db.prepare('SELECT * FROM tutoring_classes WHERE id=?').get(r.data.id);assert.equal(cls.meeting_total,6);assert.equal(cls.capacity,2);
 const enroll=f.DB.db.prepare('SELECT * FROM enrollments WHERE class_id=?').all(cls.id);assert.deepEqual(enroll.map(e=>e.total),[6,6]);
 const history=(await f.request('admin','classes/'+cls.id+'/meeting-history')).data.meetings;assert.equal(history.length,6);assert.equal(f.DB.db.prepare('SELECT count(*) AS n FROM sessions WHERE class_meeting_id IN (SELECT id FROM class_meetings WHERE class_id=?)').get(cls.id).n,12);
 assert.equal((await f.request('teacher','classes/'+cls.id+'/meetings','POST',{...schedules(1)[0],id:crypto.randomUUID()})).status,409);
 assert.equal((await f.request('admin','classes/'+cls.id+'/meetings','POST',{...schedules(1)[0],id:crypto.randomUUID()})).status,409);
 assert.equal((await f.request('admin','packages/'+enroll[0].id,'PATCH',{total:8,rate:0,revision:0})).status,409);
 const reschedule=await f.request('admin','meetings/'+history[0].id,'PATCH',{action:'edit',...schedules(1)[0],date:'2099-10-01',revision:0});assert.equal(reschedule.status,200,JSON.stringify(reschedule.data));
 const sessions=f.DB.db.prepare('SELECT date FROM sessions WHERE class_meeting_id=?').all(history[0].id);assert.ok(sessions.every(s=>s.date==='2099-10-01'));
 const school=(await f.request('admin','school')).data;assert.equal(school.classes.find(c=>c.id===cls.id).scheduled_meetings,6);
});

test('Group capacity follows selected pupils and grows automatically when another pupil joins',async t=>{
 const f=await setup(t),created=await f.request('admin','classes','POST',body(f,{capacity:49}));assert.equal(created.status,200,JSON.stringify(created.data));const id=created.data.id;
 assert.equal(f.DB.db.prepare('SELECT capacity FROM tutoring_classes WHERE id=?').get(id).capacity,2);
 const third=await f.create('students',{name:'Nadia Putri',grade:'6 SD',school:'SD Harapan'}),joined=await f.request('admin','classes/'+id+'/enroll','POST',{id:crypto.randomUUID(),studentId:third,rate:0});assert.equal(joined.status,200,JSON.stringify(joined.data));
 assert.equal(f.DB.db.prepare('SELECT capacity FROM tutoring_classes WHERE id=?').get(id).capacity,3);assert.equal(f.DB.db.prepare('SELECT count(*) AS n FROM sessions WHERE enrollment_id=?').get(joined.data.id).n,6);
});

test('Admin may create a class without meeting times and schedule its full plan later',async t=>{
 const f=await setup(t),created=await f.request('admin','classes','POST',body(f,{meetings:[]}));assert.equal(created.status,200,JSON.stringify(created.data));const id=created.data.id;
 assert.equal(f.DB.db.prepare('SELECT meeting_total FROM tutoring_classes WHERE id=?').get(id).meeting_total,6);assert.equal(f.DB.db.prepare('SELECT count(*) AS n FROM class_meetings WHERE class_id=?').get(id).n,0);
 const first=await f.request('admin','classes/'+id+'/complete-plan','POST',{meetings:schedules(1),revision:0});assert.equal(first.status,200,JSON.stringify(first.data));assert.equal(f.DB.db.prepare('SELECT count(*) AS n FROM class_meetings WHERE class_id=?').get(id).n,1);
 const rest=await f.request('admin','classes/'+id+'/complete-plan','POST',{meetings:schedules(6).slice(1),revision:1});assert.equal(rest.status,200,JSON.stringify(rest.data));assert.equal(f.DB.db.prepare('SELECT count(*) AS n FROM class_meetings WHERE class_id=?').get(id).n,6);
});

test('Missing schedules, invalid participants and schedule conflicts leave no partial class or roster',async t=>{
 const f=await setup(t);
 for(const changes of [{meetings:schedules(5)},{meetingTotal:0},{studentIds:[f.student,f.student]},{kind:'private',studentIds:[f.student,f.other]},{meetings:[schedules(1)[0],...schedules(5)]}]){
 const b=body(f,changes),r=await f.request('admin','classes','POST',b);assert.ok([400,409].includes(r.status),JSON.stringify(r.data));assert.equal(f.DB.db.prepare('SELECT id FROM tutoring_classes WHERE id=?').get(b.id),undefined);
 }
 assert.equal((await f.request('teacher','classes','POST',body(f))).status,403);
});

test('Existing group can complete missing schedule slots once, without duplicating old records',async t=>{
 const f=await setup(t),id=crypto.randomUUID();f.DB.db.prepare("INSERT INTO tutoring_classes(id,course_id,teacher_id,name,kind,capacity,fee_rate,meeting_total,created_at) VALUES(?,'math',?,'Grup lama','group',2,60000,6,?)").run(id,f.teacher,new Date().toISOString());
 const r=await f.request('admin','classes/'+id+'/complete-plan','POST',{meetings:schedules(6),revision:0});assert.equal(r.status,200,JSON.stringify(r.data));
 assert.equal((await f.request('admin','classes/'+id+'/complete-plan','POST',{meetings:schedules(6),revision:0})).status,409);
 assert.equal((await f.request('admin','classes/'+id+'/meeting-history')).data.meetings.length,6);
 assert.equal((await f.request('admin','classes/'+id+'/enroll','POST',{studentId:f.student,total:4,rate:0})).status,409);
 const joined=await f.request('admin','classes/'+id+'/enroll','POST',{studentId:f.student,rate:0});assert.equal(joined.status,200,JSON.stringify(joined.data));assert.equal(f.DB.db.prepare('SELECT total FROM enrollments WHERE id=?').get(joined.data.id).total,6);
});
import {readFileSync} from 'node:fs';

test('Migration normalizes old group totals and repairs future rosters while preserving historical attendance',async t=>{
 const f=await setup(t),id=await f.createLegacyClass({courseId:'math',name:'Grup lama Raka dan Aisyah',kind:'group',capacity:2,teacherId:f.teacher,feeRate:60000});
 const a=await f.create('classes/'+id+'/enroll',{studentId:f.student,total:4,rate:0}),b=await f.create('classes/'+id+'/enroll',{studentId:f.other,total:8,rate:0});
 const meetings=[];for(const x of schedules(8))meetings.push(await f.create('classes/'+id+'/meetings',x));
 const history=f.DB.db.prepare('SELECT id FROM sessions WHERE enrollment_id=? AND class_meeting_id=?').get(a,meetings[0]);
 f.DB.db.prepare("UPDATE class_meetings SET date='2020-01-15' WHERE id=?").run(meetings[0]);f.DB.db.prepare("UPDATE sessions SET date='2020-01-15',attendance='excused',attendance_note='Kegiatan sekolah' WHERE class_meeting_id=?").run(meetings[0]);
 f.DB.db.exec('ALTER TABLE tutoring_classes DROP COLUMN meeting_total;ALTER TABLE tutoring_classes DROP COLUMN plan_token;');
 f.DB.db.exec(readFileSync(new URL('../drizzle/0013_class_meeting_plan.sql',import.meta.url),'utf8'));f.DB.db.exec(readFileSync(new URL('../drizzle/0014_group_future_roster.sql',import.meta.url),'utf8'));
 assert.equal(f.DB.db.prepare('SELECT meeting_total FROM tutoring_classes WHERE id=?').get(id).meeting_total,8);
 assert.deepEqual(f.DB.db.prepare('SELECT total FROM enrollments WHERE id IN (?,?)').all(a,b).map(e=>e.total),[8,8]);
 assert.equal(f.DB.db.prepare('SELECT count(*) AS n FROM sessions WHERE enrollment_id=?').get(a).n,8);
 assert.equal(f.DB.db.prepare('SELECT attendance_note FROM sessions WHERE id=?').get(history.id).attendance_note,'Kegiatan sekolah');
});
