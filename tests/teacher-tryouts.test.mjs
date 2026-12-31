import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture,identity} from './api-fixture.mjs';
import {grade,validateAnswers} from '../server/domain.mjs';
import {unansweredQuestionNumbers} from '../public/exam-completion.js';

const questions='Berapa 2 + 3?\n4\n5\n6\n7\nB\nJumlah dua dan tiga adalah lima.';

test('Pernyataan Benar/Salah memberi nilai sebagian tanpa menganggapnya benar penuh',()=>{
 const items=[{type:'matrix',o:['Pernyataan satu','Pernyataan dua'],a:[0,1]}];
 const answers=validateAnswers('tryout:kelas',{0:[0,null]},[],0,items).answers;
 assert.equal(grade('tryout:kelas',answers,items).score,50);
 assert.equal(grade('tryout:kelas',answers,items).correct,0);
});

test('Soal tabel baru lengkap setelah semua pernyataan dijawab',async t=>{
 const questions=[{type:'matrix',topic:'Data',q:'Tentukan benar atau salah.',o:['Pernyataan A','Pernyataan B'],a:[0,1],x:''}];
 assert.deepEqual(unansweredQuestionNumbers(questions,{0:[0,null]}),[1]);
 assert.deepEqual(unansweredQuestionNumbers(questions,{0:[0,1]}),[]);
 const f=await fixture();t.after(()=>f.DB.close());
 const classId=await f.createLegacyClass({courseId:'math',teacherId:f.teacher,name:'Kelas Raka'});
 f.DB.db.prepare('UPDATE enrollments SET class_id=? WHERE id=?').run(classId,f.enrollment);
 const created=await f.request('teacher','tryouts','POST',{classId,title:'Cek data',duration:30,questions});assert.equal(created.status,200);
 const attempt=(await f.request('student','attempts','POST',{studentId:f.student,type:'tryout:'+created.data.id})).data.attempt;
 assert.equal((await f.request('student','attempts/'+attempt.id,'PATCH',{answers:{0:[0,null]},flags:[],current:0,revision:0})).status,200);
 assert.equal((await f.request('student','attempts/'+attempt.id+'/submit','POST',{revision:1})).data.code,'incomplete_exam');
 assert.equal((await f.request('student','attempts/'+attempt.id,'PATCH',{answers:{0:[0,1]},flags:[],current:0,revision:1})).status,200);
 assert.equal((await f.request('student','attempts/'+attempt.id+'/submit','POST',{revision:2})).status,200);
});

test('Pengajar menerbitkan tryout hanya untuk kelasnya dan siswa kelas tersebut mengerjakan',async t=>{
 const f=await fixture();t.after(()=>f.DB.close());
 const own=await f.createLegacyClass({courseId:'math',teacherId:f.teacher,name:'Matematika Raka'});
 const teacher2=f.DB.db.prepare('SELECT id FROM members WHERE email=?').get(identity.teacher2[1]).id;
 const other=await f.createLegacyClass({courseId:'math',teacherId:teacher2,name:'Matematika Aisyah'});
 f.DB.db.prepare('UPDATE enrollments SET class_id=? WHERE id=?').run(own,f.enrollment);
 f.DB.db.prepare('UPDATE enrollments SET class_id=? WHERE id=?').run(other,f.otherEnrollment);
 const body={classId:own,title:'Latihan Pecahan',duration:30,questions};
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
 const adminCreated=await f.request('admin','tryouts','POST',{...body,classId:other,title:'Latihan Admin'});assert.equal(adminCreated.status,200,JSON.stringify(adminCreated.data));
 const adminCatalog=(await f.request('admin','bootstrap')).data.tryouts;assert.equal(adminCatalog.length,2);
 assert.equal(adminCatalog.find(t=>t.id===adminCreated.data.id).creator_name,'Owner');
 assert.equal((await f.request('other','bootstrap')).data.tryouts[0].title,'Latihan Admin');
 assert.equal((await f.request('teacher','bootstrap')).data.tryouts.length,1);
 assert.equal((await f.request('teacher2','teacher-progress')).data.tryouts[0].title,'Latihan Admin');
 assert.equal((await f.request('teacher','tryouts/'+adminCreated.data.id,'PATCH',{active:false})).status,404);
 assert.equal((await f.request('admin','tryouts/'+adminCreated.data.id,'PATCH',{active:false})).status,200);
 assert.equal((await f.request('other','bootstrap')).data.tryouts.length,0);
});

test('Perkembangan pengajar memisahkan hasil tiap tryout dan membatasi kelas miliknya',async t=>{
 const f=await fixture();t.after(()=>f.DB.close());
 const own=await f.createLegacyClass({courseId:'math',teacherId:f.teacher,name:'Kelas Raka'});
 const teacher2=f.DB.db.prepare('SELECT id FROM members WHERE email=?').get(identity.teacher2[1]).id;
 const other=await f.createLegacyClass({courseId:'math',teacherId:teacher2,name:'Kelas Aisyah'});
 f.DB.db.prepare('UPDATE enrollments SET class_id=? WHERE id=?').run(own,f.enrollment);
 f.DB.db.prepare('UPDATE enrollments SET class_id=? WHERE id=?').run(other,f.otherEnrollment);
 const ids=[];
 for(const title of ['Tryout Pecahan','Tryout Geometri']){
  const created=await f.request('teacher','tryouts','POST',{classId:own,title,duration:30,questions});
  assert.equal(created.status,200,JSON.stringify(created.data));ids.push(created.data.id);
 }
 for(const [index,id] of ids.entries()){
  const started=await f.request('student','attempts','POST',{studentId:f.student,type:'tryout:'+id});
  assert.equal(started.status,200);
  const attempt=started.data.attempt;
  if(index===0)assert.equal((await f.request('student','attempts/'+attempt.id,'PATCH',{answers:{0:[1]},flags:[],current:0,revision:0})).status,200);
  else f.DB.db.prepare('UPDATE attempts SET deadline=? WHERE id=?').run(Date.now()-1,attempt.id);
  const submitted=await f.request('student','attempts/'+attempt.id+'/submit','POST',{revision:index===0?1:0});
  assert.equal(submitted.status,200,JSON.stringify(submitted.data));
 }
 const progress=await f.request('teacher','teacher-progress');
 assert.equal(progress.status,200,JSON.stringify(progress.data));
 assert.ok(progress.data.classes.some(c=>c.name==='Kelas Raka'));
 assert.ok(progress.data.classes.every(c=>c.name!=='Kelas Aisyah'));
 assert.deepEqual(new Set(progress.data.tryouts.map(x=>x.title)),new Set(['Tryout Pecahan','Tryout Geometri']));
 assert.equal(progress.data.results.length,2);
 assert.deepEqual(new Set(progress.data.results.map(x=>x.tryout_id)),new Set(ids));
 assert.deepEqual(new Set(progress.data.results.map(x=>x.score)),new Set([0,100]));
 assert.equal((await f.request('teacher2','teacher-progress')).data.results.length,0);
 assert.equal((await f.request('student','teacher-progress')).status,403);
 assert.equal((await f.request('admin','teacher-progress')).status,403);
});

test('Tryout mendukung bacaan, gambar, benar salah, dan beberapa kunci jawaban',async t=>{
 const f=await fixture();t.after(()=>f.DB.close());
 const own=await f.createLegacyClass({courseId:'math',teacherId:f.teacher,name:'Matematika Raka'});
 f.DB.db.prepare('UPDATE enrollments SET class_id=? WHERE id=?').run(own,f.enrollment);
 const image='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScL/nwAAAABJRU5ErkJggg==';
 const items=[
  {type:'single',topic:'Membaca informasi',passage:'PENGUMUMAN\n\nKegiatan dimulai pukul 08.00.\nPeserta hadir lebih awal.',image,q:'Kapan kegiatan dimulai?',o:['07.00','08.00','09.00'],a:[1],x:'Tertulis pada pengumuman.'},
  {type:'boolean',topic:'Bangun datar',passage:'',image:'',q:'Persegi memiliki empat sisi sama panjang.',o:['Benar','Salah'],a:[0],x:''},
  {type:'multi',topic:'Pecahan',passage:'',image:'',q:'Pilih pecahan senilai setengah.',o:['1/2','2/4','1/3'],a:[0,1],x:'Dua per empat sama dengan satu per dua.'},
  {type:'matrix',topic:'Data',passage:'',image:'',q:'Tentukan Benar atau Salah.',o:['Dua lebih besar dari satu.','Satu lebih besar dari dua.'],a:[0,1],x:'Bandingkan kedua bilangan.'}
 ];
 const created=await f.request('teacher','tryouts','POST',{classId:own,title:'Latihan campuran',duration:25,questions:items});assert.equal(created.status,200,JSON.stringify(created.data));
 const started=await f.request('student','attempts','POST',{studentId:f.student,type:'tryout:'+created.data.id});assert.equal(started.status,200);
 const attempt=started.data.attempt;assert.equal(attempt.questions.length,4);assert.equal(attempt.questions[0].passage,items[0].passage);assert.equal(attempt.questions[0].image,image);assert.equal('a' in attempt.questions[2],false);assert.equal(attempt.questions[2].multi,true);assert.equal(attempt.questions[3].type,'matrix');
 assert.equal((await f.request('student','attempts/'+attempt.id,'PATCH',{answers:{0:[1],1:[0],2:[0,1],3:[0,1]},flags:[],current:3,revision:0})).status,200);
 const result=await f.request('student','attempts/'+attempt.id+'/submit','POST',{revision:1});assert.equal(result.data.attempt.score,100);
 assert.equal((await f.request('teacher','tryouts','POST',{classId:own,title:'Gambar berbahaya',duration:25,questions:[{...items[0],image:'data:image/svg+xml;base64,PHN2Zz4='}]})).status,400);
 assert.equal((await f.request('teacher','tryouts','POST',{classId:own,title:'Tanpa kunci',duration:25,questions:[{...items[2],a:[]}]})).status,400);
 assert.equal((await f.request('teacher','tryouts','POST',{classId:own,title:'Kunci tabel belum lengkap',duration:25,questions:[{...items[3],a:[0]}]})).status,400);
});
