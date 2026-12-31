import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {exampleTryout} from '../public/tryout-sample.js';
import {tryoutQuestions} from '../server/tryout-questions.mjs';
import {fixture} from './api-fixture.mjs';

async function publishableQuestions(){
 return Promise.all(exampleTryout().questions.map(async q=>{
  const {imageFile,...rest}=q;
  const image=imageFile?'data:image/png;base64,'+(await readFile(new URL('../public/tryout-sample/'+imageFile,import.meta.url))).toString('base64'):'';
  return {...rest,image};
 }));
}

test('Example tryout has ten publishable questions and small original diagrams',async()=>{
 const sample=exampleTryout();
 assert.equal(sample.questions.length,10);
 assert.deepEqual(new Set(sample.questions.map(q=>q.type)),new Set(['single','matrix','multi']));
 assert.ok(sample.questions.some(q=>q.passage.includes('\n\n')));
 const questions=await publishableQuestions();
 assert.equal(tryoutQuestions(questions).length,10);
 assert.ok(JSON.stringify({classId:'example',title:sample.title,duration:sample.duration,questions}).length<60000);
});

test('Admin can publish the example for a class and its student can access ten questions',async t=>{
 const f=await fixture();t.after(()=>f.DB.close());
 const classId=await f.createLegacyClass({courseId:'math',name:'Kelas TKA',teacherId:f.teacher,feeRate:60000});
 f.DB.db.prepare('UPDATE enrollments SET class_id=? WHERE id=?').run(classId,f.enrollment);
 const sample=exampleTryout(),response=await f.request('admin','tryouts','POST',{classId,title:sample.title,duration:sample.duration,questions:await publishableQuestions()});
 assert.equal(response.status,200,JSON.stringify(response.data));
 const studentTryout=(await f.request('student','bootstrap')).data.tryouts.find(item=>item.id===response.data.id);
 assert.equal(studentTryout.question_count,10);
});
