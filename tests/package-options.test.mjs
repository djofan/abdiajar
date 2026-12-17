import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from './api-fixture.mjs';

async function setup(t,sizes=[4,8,12]){
 const f=await fixture();t.after(()=>f.DB.close());
 const course=await f.create('courses',{name:'Paket pilihan',packageSizes:sizes});
 const classId=await f.createLegacyClass({courseId:course,name:'Kelas grup pilihan',kind:'group',capacity:2,teacherId:f.teacher,feeRate:60000});
 const school=async()=> (await f.request('admin','school')).data;
 const editCourse=async(packageSizes,extra={})=>{
  const p=(await f.request('admin','bootstrap')).data.programs.find(p=>p.id===course);
  return f.request('admin','courses/'+course,'PATCH',{name:p.name,sub:p.sub,description:p.description,topics:p.topics,active:true,revision:p.revision,packageSizes,...extra});
 };
 const editClass=async(packageSizes,extra={})=>{
  const c=(await school()).classes.find(c=>c.id===classId);
  return f.request('admin','classes/'+classId,'PATCH',{name:c.name,kind:c.kind,capacity:c.capacity,teacherId:c.teacher_id,feeRate:c.fee_rate,status:c.status,revision:c.revision,packageSizes,...extra});
 };
 return {...f,course,classId,school,editCourse,editClass};
}

test('Courses persist configurable package sizes and classes inherit them; preset enrollment ignores a tampered total',async t=>{
 const f=await setup(t,[12,4,8,6]);
 const p=(await f.request('admin','bootstrap')).data.programs.find(p=>p.id===f.course);
 assert.deepEqual(p.package_sizes,[4,6,8,12]);assert.equal(p.total,undefined);
 assert.equal((await f.school()).classes.find(c=>c.id===f.classId).package_sizes,null);
 const a=await f.create('classes/'+f.classId+'/enroll',{studentId:f.student,packageChoice:'4',total:199,rate:75000});
 const b=await f.create('classes/'+f.classId+'/enroll',{studentId:f.other,packageChoice:'8',total:0,rate:55000});
 assert.equal(f.DB.db.prepare('SELECT total FROM enrollments WHERE id=?').get(a).total,4);
 assert.equal(f.DB.db.prepare('SELECT total FROM enrollments WHERE id=?').get(b).total,8);
 const bill=await f.create('invoices',{enrollmentId:a,title:'Paket empat pertemuan',quantity:4,due:'2099-01-01',period:'Tes'});
 assert.equal(f.DB.db.prepare('SELECT amount FROM invoices WHERE id=?').get(bill).amount,300000);
});

test('Class-specific choices override the course and custom enrollment supports any whole count from 1 to 200',async t=>{
 const f=await setup(t);
 assert.equal((await f.editClass([6,12])).status,200);
 assert.equal((await f.editCourse([4,10])).status,200);
 assert.deepEqual((await f.school()).classes.find(c=>c.id===f.classId).package_sizes,[6,12]);
 assert.equal((await f.request('admin','classes/'+f.classId+'/enroll','POST',{studentId:f.student,packageChoice:'8',total:8,rate:75000})).status,409);
 const a=await f.create('classes/'+f.classId+'/enroll',{studentId:f.student,packageChoice:'6',total:0,rate:75000});
 assert.equal(f.DB.db.prepare('SELECT total FROM enrollments WHERE id=?').get(a).total,6);
 for(const total of [0,201,2.5])assert.equal((await f.request('admin','classes/'+f.classId+'/enroll','POST',{studentId:f.other,packageChoice:'custom',total,rate:75000})).status,400);
 const b=await f.create('classes/'+f.classId+'/enroll',{studentId:f.other,packageChoice:'custom',total:7,rate:75000});
 assert.equal(f.DB.db.prepare('SELECT total FROM enrollments WHERE id=?').get(b).total,7);
});

test('Changing catalog choices preserves existing pupil packages; resetting a class restores live course inheritance',async t=>{
 const f=await setup(t),a=await f.create('classes/'+f.classId+'/enroll',{studentId:f.student,packageChoice:'8',total:0,rate:75000});
 assert.equal((await f.editClass([6])).status,200);assert.equal((await f.editClass(undefined)).status,200);
 assert.deepEqual((await f.school()).classes.find(c=>c.id===f.classId).package_sizes,[6]);
 assert.equal((await f.editCourse([4,12])).status,200);assert.equal((await f.editCourse(undefined)).status,200);
 assert.equal((await f.editClass(null)).status,200);
 assert.equal((await f.school()).classes.find(c=>c.id===f.classId).package_sizes,null);
 assert.equal(f.DB.db.prepare('SELECT total,rate FROM enrollments WHERE id=?').get(a).total,8);
 assert.equal((await f.request('admin','classes/'+f.classId+'/enroll','POST',{studentId:f.other,packageChoice:'6',total:6,rate:75000})).status,409);
 assert.equal((await f.request('admin','classes/'+f.classId+'/enroll','POST',{studentId:f.other,packageChoice:'12',total:0,rate:75000})).status,200);
});

test('Invalid package settings and non-admin changes are rejected without changing saved choices',async t=>{
 const f=await setup(t);
 for(const sizes of [[0],[201],[4,4],[1.5],['8'],null,{},Array.from({length:21},(_,i)=>i+1)])assert.equal((await f.editCourse(sizes)).status,400);
 for(const role of ['teacher','student']){
  assert.equal((await f.request(role,'courses/'+f.course,'PATCH',{name:'Forbidden',packageSizes:[6],revision:0})).status,403);
  assert.equal((await f.request(role,'classes/'+f.classId,'PATCH',{packageSizes:[6],revision:0})).status,403);
 }
 assert.equal((await f.editCourse([], {revision:999})).status,409);
 assert.deepEqual((await f.request('admin','bootstrap')).data.programs.find(p=>p.id===f.course).package_sizes,[4,8,12]);
 assert.equal((await f.editCourse([])).status,200);
 assert.equal((await f.request('admin','classes/'+f.classId+'/enroll','POST',{studentId:f.student,packageChoice:'4',total:4,rate:75000})).status,409);
 assert.equal((await f.request('admin','classes/'+f.classId+'/enroll','POST',{studentId:f.student,packageChoice:'custom',total:10,rate:75000})).status,200);
});

test('Renewal uses the current class choices and preserves the completed package and its original invoice',async t=>{
 const f=await setup(t),old=await f.create('classes/'+f.classId+'/enroll',{studentId:f.student,packageChoice:'custom',total:1,rate:75000});
 const meeting=await f.create('classes/'+f.classId+'/meetings',{date:'2099-07-15',time:'10:00',duration:60,mode:'Daring'});
 f.DB.db.prepare("UPDATE class_meetings SET date='2020-01-15' WHERE id=?").run(meeting);
 f.DB.db.prepare("UPDATE sessions SET date='2020-01-15' WHERE class_meeting_id=?").run(meeting);
 const session=(await f.request('teacher','meetings/'+meeting)).data.roster[0];
 assert.equal((await f.request('teacher','sessions/'+session.id,'PATCH',{action:'complete',attendance:'present',topic:'Pecahan',progress:'Memahami konsep',revision:session.revision})).status,200);
 const invoice=await f.create('invoices',{enrollmentId:old,title:'Paket lama',quantity:1,due:'2099-01-01',period:'Awal'});
 assert.equal((await f.editClass([4,12])).status,200);
 const revision=f.DB.db.prepare('SELECT revision FROM enrollments WHERE id=?').get(old).revision;
 assert.equal((await f.request('admin','enrollments/'+old+'/renew','POST',{packageChoice:'8',total:8,rate:85000,revision})).status,409);
 const next=await f.create('enrollments/'+old+'/renew',{packageChoice:'12',total:99,rate:85000,revision});
 assert.equal(f.DB.db.prepare('SELECT total,cycle FROM enrollments WHERE id=?').get(next).total,12);
 assert.equal(f.DB.db.prepare('SELECT total,cycle FROM enrollments WHERE id=?').get(next).cycle,2);
 assert.equal(f.DB.db.prepare('SELECT total FROM enrollments WHERE id=?').get(old).total,1);
 assert.equal(f.DB.db.prepare('SELECT enrollment_id,amount FROM invoices WHERE id=?').get(invoice).enrollment_id,old);
});

test('Legacy private enrollment and pupil requests follow course choices rather than a hardcoded catalog total',async t=>{
 const f=await setup(t,[4,12]);
 const requested=await f.request('student','enrollments','POST',{studentId:f.student,programId:f.course});assert.equal(requested.status,200);
 assert.equal(f.DB.db.prepare('SELECT total FROM enrollments WHERE id=?').get(requested.data.id).total,4);
 const approved=await f.create('enrollments',{studentId:f.other,programId:f.course,teacherId:f.teacher,packageChoice:'12',total:0,rate:75000});
 assert.equal(f.DB.db.prepare('SELECT total FROM enrollments WHERE id=?').get(approved).total,12);
});
