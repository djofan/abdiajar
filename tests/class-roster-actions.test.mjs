import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from './api-fixture.mjs';

async function setup(t){const f=await fixture();t.after(()=>f.DB.close());return f;}
async function makeGroup(f,name,studentIds){const response=await f.request('admin','classes','POST',{id:crypto.randomUUID(),courseId:'math',name,kind:'group',teacherId:f.teacher,feeRate:60000,meetingTotal:4,meetings:[],studentIds});assert.equal(response.status,200,JSON.stringify(response.data));return response.data.id;}

test('Admin moves a pupil before any meeting and keeps the student profile',async t=>{
 const f=await setup(t),third=await f.create('students',{name:'Nadia Putri',grade:'6 SD'}),fourth=await f.create('students',{name:'Bima Aditya',grade:'6 SD'});
 const source=await makeGroup(f,'Kelas asal',[f.student,f.other,third]),target=await makeGroup(f,'Kelas tujuan',[f.other,fourth]);
 const row=f.DB.db.prepare('SELECT id,revision FROM enrollments WHERE class_id=? AND student_id=?').get(source,third);
 assert.equal((await f.request('teacher','classes/'+source+'/roster','POST',{action:'move',enrollmentId:row.id,targetClassId:target,revision:row.revision})).status,403);
 const moved=await f.request('admin','classes/'+source+'/roster','POST',{action:'move',enrollmentId:row.id,targetClassId:target,revision:row.revision});assert.equal(moved.status,200,JSON.stringify(moved.data));
 assert.equal(f.DB.db.prepare('SELECT class_id FROM enrollments WHERE id=?').get(row.id).class_id,target);
 assert.ok(f.DB.db.prepare('SELECT id FROM students WHERE id=?').get(third));
});

test('Admin cannot remove the last two group pupils or alter a billed pupil through quick actions',async t=>{
 const f=await setup(t),source=await makeGroup(f,'Kelas dua siswa',[f.student,f.other]);
 const row=f.DB.db.prepare('SELECT id,revision FROM enrollments WHERE class_id=? AND student_id=?').get(source,f.student);
 assert.equal((await f.request('admin','classes/'+source+'/roster','POST',{action:'remove',enrollmentId:row.id,revision:row.revision})).status,409);
 const third=await f.create('students',{name:'Nadia Putri',grade:'6 SD'}),joined=await f.request('admin','classes/'+source+'/enroll','POST',{id:crypto.randomUUID(),studentId:third,rate:0});assert.equal(joined.status,200);
 const invoice=await f.request('admin','invoices','POST',{id:crypto.randomUUID(),enrollmentId:joined.data.id,totalAmount:300000,due:'2099-12-01'});assert.equal(invoice.status,200,JSON.stringify(invoice.data));
 const billed=f.DB.db.prepare('SELECT revision FROM enrollments WHERE id=?').get(joined.data.id);
 assert.equal((await f.request('admin','classes/'+source+'/roster','POST',{action:'remove',enrollmentId:joined.data.id,revision:billed.revision})).status,409);
 assert.equal(f.DB.db.prepare('SELECT status FROM enrollments WHERE id=?').get(joined.data.id).status,'active');
});

test('Admin removes an unbilled pupil while retaining the account and class history',async t=>{
 const f=await setup(t),third=await f.create('students',{name:'Nadia Putri',grade:'6 SD'}),cls=await makeGroup(f,'Kelas tiga siswa',[f.student,f.other,third]);
 const row=f.DB.db.prepare('SELECT id,revision FROM enrollments WHERE class_id=? AND student_id=?').get(cls,third);
 const removed=await f.request('admin','classes/'+cls+'/roster','POST',{action:'remove',enrollmentId:row.id,revision:row.revision});assert.equal(removed.status,200,JSON.stringify(removed.data));
 assert.equal(f.DB.db.prepare('SELECT status FROM enrollments WHERE id=?').get(row.id).status,'paused');
 assert.ok(f.DB.db.prepare('SELECT id FROM students WHERE id=?').get(third));
 assert.equal(f.DB.db.prepare("SELECT count(*) AS n FROM enrollments WHERE class_id=? AND status='active' AND closed_at IS NULL").get(cls).n,2);
});
