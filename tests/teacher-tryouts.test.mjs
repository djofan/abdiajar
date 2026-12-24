import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture,identity} from './api-fixture.mjs';

const questions='Berapa 2 + 3?\n4\n5\n6\n7\nB\nJumlah dua dan tiga adalah lima.';

test('Pengajar menerbitkan tryout hanya untuk kelasnya dan siswa kelas tersebut mengerjakan',async t=>{
 const f=await fixture();t.after(()=>f.DB.close());
 const own=await f.createLegacyClass({courseId:'math',teacherId:f.teacher,name:'Matematika Raka'});
 const teacher2=f.DB.db.prepare('SELECT id FROM members WHERE email=?').get(identity.teacher2[1]).id;
 const other=await f.createLegacyClass({courseId:'math',teacherId:teacher2,name:'Matematika Aisyah'});
 f.DB.db.prepare('UPDATE enrollments SET class_id=? WHERE id=?').run(own,f.enrollment);
 f.DB.db.prepare('UPDATE enrollments SET class_id=? WHERE id=?').run(other,f.otherEnrollment);
 const body={classId:own,title:'Latihan Pecahan',duration:30,questions};
 assert.equal((await f.request('admin','tryouts','POST',body)).status,403);
 assert.equal((await f.request('student','tryouts','POST',body)).status,403);
 assert.equal((await f.request('teacher2','tryouts','POST',body)).status,403);
 const created=await f.request('teacher','tryouts','POST',body);assert.equal(created.status,200,JSON.stringify(created.data));
 const id=created.data.id,type='tryout:'+id;
 const ownList=(await f.request('student','bootstrap')).data.tryouts;
 assert.equal(ownList.length,1);assert.equal(ownList[0].title,'Latihan Pecahan');
 assert.equal((await f.request('other','bootstrap')).data.tryouts.length,0);
 assert.equal((await f.request('teacher2','bootstrap')).data.tryouts.length,0);
 assert.equal((await f.request('teacher','attempts','POST',{studentId:f.student,type})).status,403);
 assert.equal((await f.request('other','attempts','POST',{studentId:f.other,type})).status,403);
 const start=await f.request('student','attempts','POST',{studentId:f.student,type});assert.equal(start.status,200,JSON.stringify(start.data));
 const attempt=start.data.attempt;assert.equal(attempt.questions.length,1);assert.equal('a' in attempt.questions[0],false);
 assert.equal(attempt.deadline-attempt.started,30*60000);
 assert.equal((await f.request('teacher','attempts/'+attempt.id+'/submit','POST',{revision:0})).status,403);
 assert.equal((await f.request('student','attempts/'+attempt.id,'PATCH',{answers:{0:[1]},flags:[],current:0,revision:0})).status,200);
 const result=await f.request('student','attempts/'+attempt.id+'/submit','POST',{revision:1});assert.equal(result.data.attempt.score,100);
 assert.equal((await f.request('teacher','tryouts/'+id,'PATCH',{active:false})).status,200);
 assert.equal((await f.request('student','bootstrap')).data.tryouts.length,0);
 assert.equal((await f.request('student','results/'+attempt.id)).status,200);
});
