import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from './api-fixture.mjs';
import {today} from '../server/domain.mjs';

test('Admin records payment directly for one approved teaching attendance',async t=>{
 const f=await fixture();t.after(()=>f.DB.close());
 const classId=await f.createLegacyClass({courseId:'math',name:'Matematika Raka',teacherId:f.teacher,feeRate:60000});
 await f.create('classes/'+classId+'/enroll',{studentId:f.student,total:4,rate:0});
 const meeting=await f.create('classes/'+classId+'/meetings',{date:'2099-07-15',time:'10:00',duration:60,mode:'Daring'});
 f.DB.db.prepare("UPDATE class_meetings SET date='2020-01-15' WHERE id=?").run(meeting);
 f.DB.db.prepare("UPDATE sessions SET date='2020-01-15' WHERE class_meeting_id=?").run(meeting);
 const read=async()=>(await f.request('teacher','meetings/'+meeting)).data;
 const roster=(await read()).roster[0];
 assert.equal((await f.request('teacher','sessions/'+roster.id,'PATCH',{action:'attendance',attendance:'present',revision:roster.revision})).status,200);
 const claim=await f.request('teacher','meetings/'+meeting+'/teaching-attendance','POST',{confirmed:true,meetingRevision:(await read()).meeting.revision,note:'Selesai mengajar'});
 assert.equal(claim.status,200,JSON.stringify(claim.data));
 const id=claim.data.id,pay={action:'pay',paidOn:today(),method:'Transfer bank',reference:'',revision:1};
 assert.equal((await f.request('admin','teaching-attendance/'+id,'PATCH',pay)).status,409);
 assert.equal((await f.request('admin','teaching-attendance/'+id,'PATCH',{action:'approve',revision:0})).status,200);
 assert.equal((await f.request('teacher','teaching-attendance/'+id,'PATCH',pay)).status,403);
 const paid=await f.request('admin','teaching-attendance/'+id,'PATCH',pay);assert.equal(paid.status,200,JSON.stringify(paid.data));
 assert.equal((await f.request('admin','teaching-attendance/'+id,'PATCH',pay)).status,409);
 const batch=f.DB.db.prepare('SELECT b.* FROM payroll_batches b JOIN payroll_items i ON i.batch_id=b.id WHERE i.attendance_id=?').get(id);
 assert.equal(batch.status,'paid');assert.equal(batch.total,60000);assert.equal(batch.note,'Pembayaran langsung per absensi');assert.equal(batch.reference,'');
 const dashboard=(await f.request('teacher','bootstrap?from=2020-01-01&to=2020-01-31')).data;
 assert.equal(dashboard.school.attendance.find(a=>a.id===id).payroll_status,'paid');
});
