// Local-only operational QA. All created people and classes carry an explicit QA label.
import './sites-env.mjs';
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {resolve} from 'node:path';
import {today} from '../server/domain.mjs';

const origin='http://localhost:3000',mode=process.argv[2]||'run';
if(process.argv.length>3||!['run','setup','inspect','cleanup'].includes(mode))throw new Error('Gunakan run, setup, inspect, atau cleanup; hanya localhost:3000.');
const file=resolve('outputs/qa-operasional-live.json'),cookies={},checks=[];
let state;
async function request(role,path,method='GET',body,expected=200){
 const response=await fetch(origin+'/api/'+path,{method,headers:{origin,'content-type':'application/json',cookie:cookies[role]||''},body:method==='GET'?undefined:JSON.stringify(body||{}),signal:AbortSignal.timeout(30000)});
 const cookie=response.headers.get('set-cookie');if(cookie)cookies[role]=cookie.split(';')[0];const data=await response.json();
 assert.equal(response.status,expected,role+' '+method+' '+path+': '+JSON.stringify(data));return data;
}
async function check(label,task){await task();checks.push({label,passed:true});console.log('PASS '+label);}
const save=()=>writeFile(file,JSON.stringify(state,null,2));
const create=(path,body)=>request('admin',path,'POST',{id:randomUUID(),...body});
const bootstrap=(student=state?.students?.[0]?.id)=>request('admin','bootstrap'+(student?'?student='+student:''));
async function loginAdmin(){await request('admin','auth/login','POST',{loginId:'admin',password:'DemoAdmin2026!!'});}
async function activate(role,memberId,password){const invitation=await request('admin','auth/issue-link','POST',{memberId});return request(role,'auth/activate','POST',{token:new URL(invitation.activationUrl).hash.slice(10),password});}
async function setup(){
 await mkdir('outputs',{recursive:true});const tag=randomUUID().slice(0,8);state={tag,students:[],classes:[],invoices:[],teacher:{loginId:'qa-tutor-'+tag,password:'QaTutorOperasional2026!'},cleaned:false};await save();
 state.teacher.id=(await create('members',{loginId:state.teacher.loginId,email:state.teacher.loginId+'@abdiajar.test',name:'QA Tutor '+tag,role:'teacher'})).id;await save();await activate('teacher',state.teacher.id,state.teacher.password);
 for(const letter of ['a','b']){
  const loginId='qa-siswa-'+letter+'-'+tag,password='QaSiswaOperasional2026!',email=loginId+'@abdiajar.test';
  const pupil={id:(await create('students',{name:'QA Siswa '+letter.toUpperCase()+' '+tag,grade:'6 SD',school:'Pengujian operasional lokal',studentEmail:email})).id,loginId,password};state.students.push(pupil);await save();
  pupil.memberId=(await bootstrap(pupil.id)).members.find(m=>m.email===email).id;await save();await activate(letter,pupil.memberId,password);
 }
 state.course=(await create('courses',{name:'QA Kursus '+tag,description:'Data uji privat/grup, laporan siswa, dan fee tutor.',topics:['Pecahan','Evaluasi']})).id;await save();
 state.classId=(await create('classes',{courseId:state.course,name:'QA Grup '+tag,kind:'group',capacity:2,teacherId:state.teacher.id,feeRate:60000})).id;state.classes.push(state.classId);await save();
 for(const [i,pupil] of state.students.entries()){pupil.enrollment=(await create('classes/'+state.classId+'/enroll',{studentId:pupil.id,total:i?8:4,rate:i?55000:75000})).id;await save();}
 const day=new Date(today()+'T12:00:00Z');day.setUTCDate(day.getUTCDate()-2);state.past=day.toISOString().slice(0,10);
 const next=new Date(today()+'T12:00:00Z');next.setUTCDate(next.getUTCDate()+2);state.future=next.toISOString().slice(0,10);
 state.meeting=(await create('classes/'+state.classId+'/meetings',{date:state.future,time:'08:00',duration:60,mode:'Daring',note:'QA sesi grup; dua paket berbeda.'})).id;await save();
 state.futureMeeting=(await create('classes/'+state.classId+'/meetings',{date:state.future,time:'10:00',duration:60,mode:'Tatap muka',location:'Ruang QA'})).id;await save();
 state.invoice=(await create('invoices',{enrollmentId:state.students[0].enrollment,title:'QA Tagihan '+tag,quantity:4,due:state.future,period:'QA paket 4 sesi'})).id;state.invoices.push(state.invoice);await save();
 // Only the freshly created QA meeting is moved to the past to test after-teaching behavior without waiting an hour.
 assert.match(state.meeting,/^[a-f0-9-]{36}$/);assert.match(state.past,/^\d{4}-\d{2}-\d{2}$/);
 const sql=resolve('outputs/qa-operasional-shift.sql');await writeFile(sql,`UPDATE class_meetings SET date='${state.past}' WHERE id='${state.meeting}';\nUPDATE sessions SET date='${state.past}' WHERE class_meeting_id='${state.meeting}';\n`);
 const result=spawnSync(process.execPath,['--import','./scripts/sites-env.mjs','./node_modules/wrangler/bin/wrangler.js','d1','execute','DB','--local','--config','dist/server/wrangler.json','--persist-to','.wrangler/state','--file',sql],{encoding:'utf8'});if(result.status!==0)throw new Error('Penyiapan waktu QA gagal: '+result.stderr);
 console.log(JSON.stringify({teacher:state.teacher,student:state.students[0],classId:state.classId,meetingId:state.meeting,invoiceId:state.invoice}));
}
async function automate(){
 await request('teacher','auth/login','POST',state.teacher);await request('a','auth/login','POST',state.students[0]);
 let meeting=await request('teacher','meetings/'+state.meeting);const a=meeting.roster.find(s=>s.enrollment_id===state.students[0].enrollment),b=meeting.roster.find(s=>s.enrollment_id===state.students[1].enrollment);
 await request('teacher','sessions/'+a.id,'PATCH',{action:'attendance',attendance:'present',revision:a.revision});
 await request('teacher','sessions/'+a.id,'PATCH',{action:'complete',attendance:'present',topic:'Pecahan senilai',progress:'Dapat menjawab 8 dari 10 soal.',score:80,homework:'Latihan nomor 1–5',nextPlan:'Soal cerita',revision:a.revision+1});
 await request('teacher','sessions/'+b.id,'PATCH',{action:'attendance',attendance:'excused',attendanceNote:'Izin kegiatan sekolah QA',revision:b.revision});
 meeting=await request('teacher','meetings/'+state.meeting);state.attendance=(await request('teacher','meetings/'+state.meeting+'/teaching-attendance','POST',{confirmed:true,meetingRevision:meeting.meeting.revision,note:'Selesai mengajar QA'})).id;await save();
 await request('admin','teaching-attendance/'+state.attendance,'PATCH',{action:'approve',revision:0});
 state.payroll=(await create('payroll',{teacherId:state.teacher.id,from:state.past,to:today(),due:today()})).id;await save();
 await request('admin','payroll/'+state.payroll,'PATCH',{action:'pay',paidOn:today(),method:'Transfer bank',reference:'QA-FEE-'+state.tag,revision:0});
 await request('admin','invoices/'+state.invoice,'PATCH',{action:'record-payment',paidOn:today(),method:'Transfer bank',reference:'QA-TAGIHAN-'+state.tag,revision:0});
}
async function inspect(){
 await request('teacher','auth/login','POST',state.teacher);await request('a','auth/login','POST',state.students[0]);await request('b','auth/login','POST',state.students[1]);
 const a=await request('a','bootstrap'),b=await request('b','bootstrap'),staff=await request('teacher','school?from='+state.past+'&to='+today());
 await check('Setiap akun siswa hanya memuat profil sendiri dan tidak melihat fee tutor',async()=>{assert.deepEqual(a.students.map(s=>s.id),[state.students[0].id]);assert.equal(a.school,null);assert.equal(JSON.stringify(a).includes('"fee_rate"'),false);await request('a','meetings/'+state.meeting,'GET',undefined,403);});
 await check('Paket grup 4 dan 8 sesi berkurang sesuai kehadiran, sekali saja',async()=>{assert.equal(a.enrollments.find(e=>e.id===state.students[0].enrollment).completed,1);assert.equal(b.enrollments.find(e=>e.id===state.students[1].enrollment).completed,0);assert.equal(staff.packages.find(e=>e.id===state.students[0].enrollment).total,4);assert.equal(staff.packages.find(e=>e.id===state.students[1].enrollment).total,8);});
 await check('Laporan harian dan nilai evaluasi tersimpan pada akun siswa',async()=>{const report=a.sessions.find(s=>s.class_meeting_id===state.meeting);assert.equal(report.status,'done');assert.ok(report.report_topic);assert.ok(report.report_progress);assert.ok(Number.isInteger(report.report_score));const summary=await request('a','lesson-summary?from='+state.past+'&to='+today());assert.equal(summary.summary.meetings,1);assert.equal(summary.summary.average,report.report_score);});
 await check('Satu pertemuan grup menghasilkan satu absensi mengajar dan satu fee',async()=>{const rows=staff.attendance.filter(x=>x.meeting_id===state.meeting);assert.equal(rows.length,1);assert.equal(rows[0].fee_rate,60000);assert.equal(rows[0].status,'approved');assert.equal(rows[0].payroll_status,'paid');state.attendance=rows[0].id;state.payroll=rows[0].batch_id;await save();});
 await check('Fee tutor dibayar manual dengan nominal otoritatif dan tidak bisa dibayar ulang',async()=>{const details=await request('admin','payroll/'+state.payroll);assert.equal(details.batch.total,60000);assert.equal(details.items.length,1);assert.equal(details.batch.status,'paid');await request('admin','payroll/'+state.payroll,'PATCH',{action:'pay',paidOn:today(),method:'Transfer bank',reference:'DUPLICATE',revision:details.batch.revision},409);await request('a','payroll/'+state.payroll,'GET',undefined,403);});
 await check('Pembayaran siswa hanya dicatat oleh admin; gateway tetap nonaktif',async()=>{const invoice=a.invoices.find(i=>i.id===state.invoice);assert.equal(invoice.status,'paid');assert.equal(invoice.amount,300000);assert.equal(a.payments.mode,'manual');await request('a','invoices/'+state.invoice,'PATCH',{action:'record-payment',paidOn:today(),method:'Tunai',revision:invoice.revision},403);await request('a','payments/'+state.invoice+'/checkout','POST',{},410);});
 const report={origin,run:state.tag,checkedAt:new Date().toISOString(),passed:checks.length,failed:0,checks};await writeFile('outputs/hasil-uji-operasional-local.json',JSON.stringify(report,null,2));return report;
}
async function cleanup(){
 if(state.cleaned)return;
 for(const classId of state.classes||[]){
  const school=await request('admin','school?from='+state.past+'&to='+state.future);
  for(const meeting of school.meetings.filter(x=>x.class_id===classId&&x.status==='scheduled'))await request('admin','meetings/'+meeting.id,'PATCH',{action:'cancel',revision:meeting.revision});
  for(const attendance of school.attendance.filter(a=>school.meetings.some(x=>x.id===a.meeting_id&&x.class_id===classId)&&!a.batch_id&&['pending','approved'].includes(a.status)))await request('admin','teaching-attendance/'+attendance.id,'PATCH',{action:'reject',note:'Penutupan data QA lokal',revision:attendance.revision});
  for(const batch of school.batches.filter(b=>b.teacher_id===state.teacher.id&&b.status==='draft'))await request('admin','payroll/'+batch.id,'PATCH',{action:'void',reason:'Penutupan data QA lokal',revision:batch.revision});
  const current=(await request('admin','school')).classes.find(c=>c.id===classId);if(current?.status==='active')await request('admin','classes/'+classId,'PATCH',{name:current.name,teacherId:current.teacher_id,kind:current.kind,capacity:current.capacity,feeRate:current.fee_rate,status:'paused',revision:current.revision});
 }
 for(const pupil of state.students||[]){
  const data=await bootstrap(pupil.id);for(const i of data.invoices.filter(i=>i.status==='unpaid'))await request('admin','invoices/'+i.id,'PATCH',{action:'void',reason:'Penutupan data QA lokal',revision:i.revision});const s=data.selected;
  if(s.active)await request('admin','students/'+s.id,'PATCH',{name:s.name,grade:s.grade,school:s.school,studentEmail:s.student_email,active:false,revision:s.revision});
  if(pupil.memberId)await request('admin','members/'+pupil.memberId,'PATCH',{name:'QA Siswa '+state.tag,role:'student',active:false});
 }
 if(state.teacher?.id)await request('admin','members/'+state.teacher.id,'PATCH',{name:'QA Tutor '+state.tag,role:'teacher',active:false});
 if(state.course){const p=(await bootstrap()).programs.find(p=>p.id===state.course);if(p?.active)await request('admin','courses/'+p.id,'PATCH',{name:p.name,sub:p.sub,description:p.description,topics:p.topics,active:false,revision:p.revision});}
 state.cleaned=true;await save();console.log('PASS Data QA diarsipkan; riwayat dan akun utama tetap dipertahankan.');
}

await loginAdmin();
try{
 if(mode==='setup'){await setup();}
 else if(mode==='cleanup'){state=JSON.parse(await readFile(file,'utf8'));await cleanup();}
 else if(mode==='inspect'){state=JSON.parse(await readFile(file,'utf8'));console.log(JSON.stringify(await inspect()));}
 else{try{await setup();await automate();console.log(JSON.stringify(await inspect()));}finally{if(state?.classId)await cleanup();}}
}finally{for(const role of Object.keys(cookies))await request(role,'auth/logout','POST',{}).catch(()=>{});}
