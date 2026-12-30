import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fixture,identity} from './api-fixture.mjs';
import {portalFixture,exampleData} from './portal-fixture.mjs';

test('Admin can monitor but cannot record attendance, publish or revise reports, close lessons or claim teaching fees',async t=>{
 const f=await fixture();t.after(()=>f.DB.close());
 const classId=await f.createLegacyClass({courseId:'math',name:'Matematika Raka',teacherId:f.teacher,kind:'private',capacity:1,feeRate:60000});
 await f.create('classes/'+classId+'/enroll',{studentId:f.student,total:4,rate:0});
 const meeting=await f.create('classes/'+classId+'/meetings',{date:'2099-07-15',time:'10:00',duration:60,mode:'Daring'});
 f.DB.db.prepare("UPDATE class_meetings SET date='2020-01-15' WHERE id=?").run(meeting);
 f.DB.db.prepare("UPDATE sessions SET date='2020-01-15' WHERE class_meeting_id=?").run(meeting);
 const read=async role=>(await f.request(role,'meetings/'+meeting)).data;
 const s=(await read('admin')).roster[0];
 for(const action of ['attendance','complete','journal']){
  const r=await f.request('admin','sessions/'+s.id,'PATCH',{action,attendance:'present',topic:'Pecahan',progress:'Memahami konsep',revision:s.revision});assert.equal(r.status,403);
 }
 assert.equal((await f.request('admin','meetings/'+meeting,'PATCH',{action:'finish',revision:0})).status,403);
 assert.equal((await f.request('admin','meetings/'+meeting+'/teaching-attendance','POST',{confirmed:true,meetingRevision:0})).status,403);
 assert.equal((await read('admin')).roster[0].attendance,'unrecorded');
 const report={action:'complete',attendance:'present',topic:'Pecahan',progress:'Memahami konsep',score:90,revision:s.revision};
 assert.equal((await f.request('teacher','sessions/'+s.id,'PATCH',report)).status,200);
 const published=(await read('admin')).roster[0];assert.equal(published.report_score,90);
 assert.equal((await f.request('admin','sessions/'+s.id,'PATCH',{...report,action:'journal',progress:'Perubahan admin',revision:published.revision})).status,403);
 const current=await read('teacher');const claim=await f.request('teacher','meetings/'+meeting+'/teaching-attendance','POST',{confirmed:true,meetingRevision:current.meeting.revision,note:'Selesai mengajar'});assert.equal(claim.status,200);
 assert.equal((await f.request('admin','teaching-attendance/'+claim.data.id,'PATCH',{action:'approve',revision:0})).status,200);
});

test('Admin cannot claim teaching attendance even when assigned as a legacy teacher',async t=>{
 const f=await fixture();t.after(()=>f.DB.close());
 const id=await f.createLegacyClass({courseId:'math',name:'Kelas lama',teacherId:f.owner,kind:'private',capacity:1,feeRate:60000});
 await f.create('classes/'+id+'/enroll',{studentId:f.student,total:4,rate:0});
 const meeting=await f.create('classes/'+id+'/meetings',{date:'2099-07-15',time:'10:00',duration:60,mode:'Daring'});
 assert.equal((await f.request('admin','meetings/'+meeting+'/teaching-attendance','POST',{confirmed:true,meetingRevision:0})).status,403);
});

test('Admin pupil attendance and report screens show no recording controls',()=>{
 const d=exampleData();d.user.role='admin';d.sessions=d.sessions.map(s=>({...s,teacher_id:d.user.id}));
 const page=portalFixture({data:d});assert.equal(page.run('canRecordSession(d.sessions[0])'),false);
 assert.doesNotMatch(page.run('attendancePage()'),/data-action="attendance-form"/);
 assert.doesNotMatch(page.run('reportsPage()'),/data-action="journal-form"/);
});

test('Admin class history includes all dates independently of the fee period and excludes other classes',async t=>{
 const f=await fixture();t.after(()=>f.DB.close());
 const cls=await f.createLegacyClass({courseId:'math',name:'Matematika Raka',teacherId:f.teacher,kind:'private',capacity:1,feeRate:60000});
 await f.create('classes/'+cls+'/enroll',{studentId:f.student,total:4,rate:0});
 const first=await f.create('classes/'+cls+'/meetings',{date:'2099-07-15',time:'10:00',duration:60,mode:'Daring'});
 const second=await f.create('classes/'+cls+'/meetings',{date:'2099-08-15',time:'10:00',duration:60,mode:'Daring'});
 f.DB.db.prepare("UPDATE class_meetings SET date='2020-01-15' WHERE id=?").run(first);
 const result=await f.request('admin','classes/'+cls+'/meeting-history?from=2026-01-01&to=2026-01-31');assert.equal(result.status,200);assert.deepEqual(result.data.meetings.map(x=>x.id),[second,first]);assert.ok(result.data.meetings.every(x=>x.class_id===cls));
 assert.deepEqual((await f.request('teacher','classes/'+cls+'/meeting-history')).data.meetings.map(x=>x.id),[second,first]);
 const other=await f.createLegacyClass({courseId:'math',name:'Kelas Pengajar Lain',teacherId:f.DB.db.prepare('SELECT id FROM members WHERE email=?').get(identity.teacher2[1]).id});
 assert.equal((await f.request('teacher','classes/'+other+'/meeting-history')).status,403);
 assert.equal((await f.request('student','classes/'+cls+'/meeting-history')).status,403);
 assert.equal((await f.request('admin','classes/missing/meeting-history')).status,404);
});

test('Teacher attendance endpoint returns each assigned meeting once across all dates',async t=>{
 const f=await fixture();t.after(()=>f.DB.close());
 const cls=await f.createLegacyClass({courseId:'math',name:'Matematika Raka',teacherId:f.teacher,kind:'private',capacity:1,feeRate:60000});
 await f.create('classes/'+cls+'/enroll',{studentId:f.student,total:4,rate:0});
 const meeting=await f.create('classes/'+cls+'/meetings',{date:'2099-07-15',time:'10:00',duration:60,mode:'Daring'});
 const response=await f.request('teacher','attendance-meetings');assert.equal(response.status,200);
 assert.equal(response.data.meetings.filter(x=>x.id===meeting).length,1);
 assert.equal((await f.request('teacher2','attendance-meetings')).data.meetings.some(x=>x.id===meeting),false);
 assert.equal((await f.request('student','attendance-meetings')).status,403);
 assert.equal((await f.request('admin','attendance-meetings')).status,403);
});
