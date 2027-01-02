import {authenticate,authRoute,hashPassword} from './auth.mjs';
import {materials} from './catalog.mjs';
import {QUESTION_BANK} from './questions.mjs';
import {accountRoles,ApiError,fail,text,integer,email,phone,loginId,choice,validDate,minutes,wibTimestamp,safeUrl,scheduleInput,validateAnswers,grade,publicQuestions,today} from './domain.mjs';
import {availableLoginId} from './login-id.mjs';
import {attendanceInput,lessonReportInput,presentStatuses} from './lessons.mjs';
import {tryoutQuestions} from './tryout-questions.mjs';
import {unansweredQuestionNumbers} from '../public/exam-completion.js';
import {courseCatalog,schoolData,schoolRoute,renewPackage} from './school.mjs';
import {readPackageSizes,resolvePackageTotal} from './package-options.mjs';
import {listNotifications,markNotificationRead} from './notifications.mjs';
const id=()=>crypto.randomUUID();
const stamp=()=>new Date().toISOString();
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store, private','x-content-type-options':'nosniff','vary':'Cookie'}});
const stmt=(db,sql,args=[])=>db.prepare(sql).bind(...args);
const one=(db,sql,args=[])=>stmt(db,sql,args).first();
const all=async(db,sql,args=[]) => (await stmt(db,sql,args).all()).results;
const run=(db,sql,args=[])=>stmt(db,sql,args).run();
const changed=r=>(r.meta?.changes||0)>0;
function profileAvatar(value){
 if(value==='')return null;
 if(typeof value!=='string'||value.length>220000||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value))fail(400,'Foto profil harus berupa gambar JPG berukuran kecil.');
 const bytes=Buffer.from(value.slice('data:image/jpeg;base64,'.length),'base64');
 if(bytes.length<100||bytes.length>160000||bytes[0]!==0xff||bytes[1]!==0xd8||bytes[2]!==0xff||bytes.at(-2)!==0xff||bytes.at(-1)!==0xd9)fail(400,'Foto profil tidak valid atau terlalu besar.');
 return value;
}
const revision=b=>integer(b.revision,'Versi data',0,2147483647);
function requireAdmin(m){if(m.role!=='admin')fail(403,'Hanya admin yang dapat melakukan tindakan ini.','forbidden');}
function requireStaff(m){if(!['admin','teacher'].includes(m.role))fail(403,'Tindakan ini hanya tersedia untuk pengajar dan admin.','forbidden');}
const auditStatement=(db,m,action,entity,description)=>stmt(db,'INSERT INTO audit_log(id,member_id,action,entity_id,description,created_at) VALUES(?,?,?,?,?,?)',[id(),m.id,action,entity,description,stamp()]);
async function audit(db,m,action,entity,description){await auditStatement(db,m,action,entity,description).run();}
const member=authenticate;
function accountStudent(db,key,name,address){return stmt(db,"INSERT INTO students(id,name,grade,student_email,created_at) SELECT ?,?,'Belum diisi',?,? WHERE NOT EXISTS(SELECT 1 FROM students WHERE lower(student_email)=lower(?))",['account-'+key,name,address,stamp(),address]);}
async function ensureStudentAccountUnique(db,address,exclude=''){if(address&&await one(db,"SELECT id FROM members WHERE email=? AND role='parent'",[address]))fail(409,'Email ini milik akun yang telah dihapus. Gunakan email siswa yang berbeda.');if(address&&await one(db,"SELECT id FROM students WHERE active=1 AND lower(student_email)=? AND id<>? LIMIT 1",[address,exclude]))fail(409,'Akun siswa ini sudah terhubung ke murid aktif lain. Gunakan akun siswa yang berbeda.','student_account_in_use');}
async function studentAccountKey(db,value){if(typeof value==='string'&&value.startsWith('member:')){const account=await one(db,"SELECT email FROM members WHERE email=? AND active=1 AND role='student'",[value]);if(!account)fail(400,'Pilih akun siswa yang aktif.');return account.email;}return email(value);}
async function studentAccountStatements(db,address,name,reserved){const identifier=await availableLoginId(db,address,reserved);return [stmt(db,'INSERT OR IGNORE INTO members(id,email,contact_email,name,role,created_at) VALUES(?,?,?,?,?,?)',[id(),address,address.startsWith('member:')?null:address,name.slice(0,100),'student',stamp()]),stmt(db,'INSERT INTO auth_login_ids(member_id,login_id) SELECT id,? FROM members WHERE email=? ON CONFLICT(member_id) DO NOTHING',[identifier,address])];}
async function studentsFor(db,m){
 if(m.role==='admin')return all(db,'SELECT * FROM students ORDER BY active DESC,name LIMIT 500');
 if(m.role==='teacher'){
  const rows=await all(db,`SELECT s.*,EXISTS(SELECT 1 FROM enrollments own WHERE own.student_id=s.id AND own.teacher_id=? AND own.status IN ('active','paused')) AS class_access FROM students s WHERE EXISTS(SELECT 1 FROM enrollments e WHERE e.student_id=s.id AND ((e.teacher_id=? AND e.status IN ('active','paused')) OR EXISTS(SELECT 1 FROM sessions lesson JOIN class_meetings backup ON backup.id=lesson.class_meeting_id WHERE lesson.enrollment_id=e.id AND backup.teacher_id=? AND backup.status<>'cancelled'))) ORDER BY s.active DESC,s.name LIMIT 500`,[m.id,m.id,m.id]);
  return rows.map(({class_access,...s})=>class_access?s:{...s,student_email:null,parent_email:null});
 }
 if(m.role==='student')return all(db,'SELECT * FROM students WHERE student_email=? AND active=1 ORDER BY name',[m.email]);fail(403,'Peran akun tidak tersedia.','forbidden');
}
async function studentAccess(db,m,studentId){const s=await one(db,'SELECT * FROM students WHERE id=?',[studentId]);if(!s)fail(404,'Murid tidak ditemukan.');if(m.role==='admin')return s;if(m.role==='teacher'){const e=await one(db,"SELECT id FROM enrollments WHERE student_id=? AND teacher_id=? AND status IN ('active','paused')",[s.id,m.id]);if(e)return s;}if(s.active&&m.role==='student'&&s.student_email===m.email)return s;fail(403,'Anda tidak memiliki akses ke data murid ini.','forbidden');}
async function enrollmentAccess(db,m,enrollmentId,{active=false,staff=false}={}){if(staff)requireStaff(m);const e=await one(db,'SELECT e.*,s.active AS student_active FROM enrollments e JOIN students s ON s.id=e.student_id WHERE e.id=?',[enrollmentId]);if(!e)fail(404,'Kelas tidak ditemukan.');await studentAccess(db,m,e.student_id);if(m.role==='teacher'&&e.teacher_id!==m.id)fail(403,'Kelas ini tidak ditugaskan kepada Anda.','forbidden');if(active&&(e.status!=='active'||!e.student_active))fail(409,'Kelas atau murid sedang tidak aktif.');return e;}
async function sessionAccess(db,m,sessionId,{staff=false}={}){
 if(staff)requireStaff(m);
 const s=await one(db,'SELECT s.*,coalesce(cm.teacher_id,e.teacher_id) AS actual_teacher_id FROM sessions s JOIN enrollments e ON e.id=s.enrollment_id LEFT JOIN class_meetings cm ON cm.id=s.class_meeting_id WHERE s.id=?',[sessionId]);if(!s)fail(404,'Sesi tidak ditemukan.');
 if(m.role!=='teacher'){const e=await enrollmentAccess(db,m,s.enrollment_id,{staff});return {...s,enrollment:e};}
 const e=await one(db,'SELECT e.*,st.active AS student_active FROM enrollments e JOIN students st ON st.id=e.student_id WHERE e.id=?',[s.enrollment_id]);
 if(s.actual_teacher_id!==m.id&&(staff||e.teacher_id!==m.id))fail(403,'Absensi dan laporan hanya dapat diisi pengajar yang bertugas pada pertemuan ini.','forbidden');
 return {...s,enrollment:{...e,session_teacher_id:s.actual_teacher_id}};
}
const sessionSelect=`SELECT s.*,e.student_id,e.program_id,coalesce(cm.teacher_id,e.teacher_id) AS teacher_id,e.teacher_id AS primary_teacher_id,coalesce(cm.scheduled_teacher_id,e.teacher_id) AS scheduled_teacher_id,m.name AS teacher_name,planned.name AS scheduled_teacher_name,reporter.name AS report_author,recorder.name AS attendance_author,(SELECT ta.note FROM teaching_attendance ta WHERE ta.meeting_id=s.class_meeting_id LIMIT 1) AS teaching_note FROM sessions s JOIN enrollments e ON e.id=s.enrollment_id LEFT JOIN class_meetings cm ON cm.id=s.class_meeting_id LEFT JOIN members m ON m.id=coalesce(cm.teacher_id,e.teacher_id) LEFT JOIN members planned ON planned.id=coalesce(cm.scheduled_teacher_id,e.teacher_id) LEFT JOIN members reporter ON reporter.id=s.report_by LEFT JOIN members recorder ON recorder.id=s.attendance_by`;
const requestSelect=`SELECT r.*,e.student_id,e.program_id,m.name AS requested_by FROM schedule_requests r JOIN enrollments e ON e.id=r.enrollment_id JOIN members m ON m.id=r.created_by`;
const invoiceSelect=`SELECT i.*,e.student_id,e.program_id,(SELECT coalesce(sum(p.amount),0) FROM invoice_payments p WHERE p.invoice_id=i.id) AS recorded_amount FROM invoices i JOIN enrollments e ON e.id=i.enrollment_id`;
const collisionClause=`NOT EXISTS(SELECT 1 FROM sessions other JOIN enrollments oe ON oe.id=other.enrollment_id LEFT JOIN class_meetings other_meeting ON other_meeting.id=other.class_meeting_id WHERE other.id<>? AND (other.status='done' OR (other.status='scheduled' AND other.closed_at IS NULL)) AND other.date=? AND (oe.student_id=? OR (coalesce(other_meeting.teacher_id,oe.teacher_id) IS NOT NULL AND coalesce(other_meeting.teacher_id,oe.teacher_id)=?)) AND (CAST(substr(other.time,1,2) AS INTEGER)*60+CAST(substr(other.time,4,2) AS INTEGER))<? AND (CAST(substr(other.time,1,2) AS INTEGER)*60+CAST(substr(other.time,4,2) AS INTEGER)+other.duration)>?) AND EXISTS(SELECT 1 FROM enrollments cap JOIN students cs ON cs.id=cap.student_id JOIN members ct ON ct.id=cap.teacher_id WHERE cap.id=? AND cap.revision=? AND cap.status='active' AND cs.active=1 AND ct.active=1 AND (SELECT count(*) FROM sessions so WHERE so.enrollment_id=cap.id AND (so.status='done' OR (so.status='scheduled' AND so.closed_at IS NULL)) AND so.id<>?)<cap.total)`;
const collisionArgs=(e,s,ignore='')=>[ignore,s.date,e.student_id,e.session_teacher_id||e.teacher_id,minutes(s.time)+s.duration,minutes(s.time),e.id,e.revision,ignore];
async function ensureTeacher(db,teacherId){const t=await one(db,"SELECT id FROM members WHERE id=? AND active=1 AND role IN ('admin','teacher')",[teacherId]);if(!t)fail(400,'Pilih pengajar yang aktif.');return teacherId;}
async function finalize(db,attempt){for(let n=0;n<4;n++){if(attempt.status==='submitted')return attempt;const g=grade(attempt.type,JSON.parse(attempt.answers),questionsFor(attempt));const r=await run(db,"UPDATE attempts SET status='submitted',correct=?,score=?,submitted=?,revision=revision+1 WHERE id=? AND status='active' AND revision=?",[g.correct,g.score,Math.min(Date.now(),attempt.deadline),attempt.id,attempt.revision]);const next=await one(db,'SELECT * FROM attempts WHERE id=?',[attempt.id]);if(changed(r)||next.status==='submitted')return next;attempt=next;}fail(409,'Jawaban berubah di perangkat lain. Muat ulang untuk melanjutkan.','conflict');}
async function attemptAccess(db,m,attemptId){if(m.role!=='student')fail(403,'Hanya siswa yang dapat mengerjakan tryout.','forbidden');let a=await one(db,'SELECT * FROM attempts WHERE id=?',[attemptId]);if(!a)fail(404,'Latihan tidak ditemukan.');if(a.user_id!==m.user_id)fail(403,'Latihan aktif hanya dapat dibuka oleh akun yang memulainya.','forbidden');await studentAccess(db,m,a.student_id);if(a.status==='active'&&a.deadline<=Date.now())a=await finalize(db,a);return a;}
const withQuestionCounts=rows=>rows.map(({questions_json,...row})=>({...row,question_count:JSON.parse(questions_json||'[]').length}));
async function tryoutCatalog(db,m,studentId){if(m.role==='admin'||m.role==='teacher')return withQuestionCounts(await all(db,`SELECT t.id,t.teacher_id,t.class_id,t.title,t.duration,t.active,t.created_at,t.questions_json,c.name AS class_name,creator.name AS creator_name,(SELECT count(*) FROM attempts a WHERE a.type=('tryout:'||t.id) AND a.status='submitted') AS submissions FROM teacher_tryouts t JOIN tutoring_classes c ON c.id=t.class_id JOIN members creator ON creator.id=t.teacher_id WHERE 1=1${m.role==='teacher'?' AND t.teacher_id=?':''} ORDER BY t.created_at DESC LIMIT 200`,m.role==='teacher'?[m.id]:[]));if(m.role==='student'&&studentId)return withQuestionCounts(await all(db,"SELECT DISTINCT t.id,t.teacher_id,t.class_id,t.title,t.duration,t.active,t.created_at,t.questions_json,c.name AS class_name FROM teacher_tryouts t JOIN tutoring_classes c ON c.id=t.class_id JOIN enrollments e ON e.class_id=t.class_id WHERE e.student_id=? AND e.status='active' AND e.closed_at IS NULL AND t.active=1 AND c.status='active' ORDER BY t.created_at DESC LIMIT 200",[studentId]));return [];}
function questionsFor(a){const qs=JSON.parse(a.questions_json||'[]');return qs.length?qs:QUESTION_BANK[a.type];}
function attemptView(a){const {questions_json,...rest}=a;const questions=questionsFor(a);return {...rest,answers:JSON.parse(a.answers),flags:JSON.parse(a.flags),questions:a.status==='submitted'?questions:publicQuestions(a.type,questions),serverNow:Date.now()};}
async function bootstrap(db,m,url,env){
 const expired=await all(db,"SELECT * FROM attempts WHERE user_id=? AND status='active' AND deadline<=?",[m.user_id,Date.now()]);for(const a of expired)await finalize(db,a);
 const students=await studentsFor(db,m);let studentId=url.searchParams.get('student');if(studentId&&!students.some(s=>s.id===studentId))fail(403,'Murid tidak tersedia untuk akun ini.','forbidden');studentId=studentId||students.find(s=>s.active)?.id||students[0]?.id||null;
 const selected=students.find(s=>s.id===studentId)||null;const teacherScope=m.role==='teacher'?' AND e.teacher_id=?':'';const args=m.role==='teacher'?[studentId,m.id]:[studentId];
 const sessionScope=m.role==='teacher'?' AND (coalesce(cm.teacher_id,e.teacher_id)=? OR e.teacher_id=?)':'',sessionArgs=m.role==='teacher'?[studentId,m.id,m.id]:[studentId];
 const primaryPupil=m.role!=='teacher'||!studentId||Boolean(await one(db,"SELECT id FROM enrollments WHERE student_id=? AND teacher_id=? AND status IN ('active','paused') LIMIT 1",[studentId,m.id]));
 const [enrollments,sessions,requests,invoices,results,members,reads,settings,logs,active,catalog,school,notifications]=await Promise.all([
 studentId?all(db,`SELECT e.*,tc.name AS class_name,tc.kind AS class_kind,m.name AS teacher_name,(SELECT count(*) FROM sessions s WHERE s.enrollment_id=e.id AND s.status='done') AS completed FROM enrollments e LEFT JOIN tutoring_classes tc ON tc.id=e.class_id LEFT JOIN members m ON m.id=e.teacher_id WHERE e.student_id=?${teacherScope} ORDER BY e.created_at`,args):[],
 studentId?all(db,`${sessionSelect} WHERE e.student_id=?${sessionScope} ORDER BY s.date DESC,s.time DESC LIMIT 500`,sessionArgs):[],
 studentId?all(db,`${requestSelect} WHERE e.student_id=?${teacherScope} ORDER BY r.created_at DESC LIMIT 200`,args):[],
 studentId?all(db,`${invoiceSelect} WHERE e.student_id=?${teacherScope} ORDER BY i.created_at DESC LIMIT 500`,args):[],
 studentId&&primaryPupil?all(db,"SELECT a.id,a.type,a.started,a.submitted,a.correct,a.score,a.student_id,a.questions_json,t.title AS tryout_title FROM attempts a LEFT JOIN teacher_tryouts t ON a.type LIKE 'tryout:%' AND substr(a.type,8)=t.id WHERE a.student_id=? AND a.status='submitted' ORDER BY a.submitted DESC LIMIT 100",[studentId]):[],
 m.role==='admin'?all(db,'SELECT m.id,m.email AS accountKey,m.contact_email AS email,m.phone,l.login_id AS loginId,m.name,m.role,m.active,EXISTS(SELECT 1 FROM auth_credentials c WHERE c.member_id=m.id) AS connected FROM members m JOIN auth_login_ids l ON l.member_id=m.id WHERE m.role IN (\'admin\',\'teacher\',\'student\') ORDER BY m.created_at'):all(db,"SELECT id,name,role,active FROM members WHERE active=1 AND role IN ('teacher','admin')"),
 all(db,'SELECT material_id FROM material_reads WHERE user_id=?',[m.user_id]),one(db,"SELECT * FROM settings WHERE id='org'"),m.role==='admin'?all(db,'SELECT a.*,m.name AS actor FROM audit_log a JOIN members m ON m.id=a.member_id ORDER BY a.created_at DESC LIMIT 40'):[],
 one(db,"SELECT * FROM attempts WHERE user_id=? AND status='active'",[m.user_id]),courseCatalog(db),schoolData(db,m,url.searchParams),listNotifications(db,m)]);
 const tryouts=await tryoutCatalog(db,m,studentId);const ids=invoices.map(i=>i.id);const orders=ids.length?await all(db,`SELECT * FROM payment_orders WHERE invoice_id IN (${ids.map(()=>'?').join(',')}) ORDER BY created_at DESC`,ids):[];const invoicePayments=ids.length?await all(db,`SELECT id,invoice_id,amount,paid_on,method,reference,created_at FROM invoice_payments WHERE invoice_id IN (${ids.map(()=>'?').join(',')}) ORDER BY created_at`,ids):[];
 const summary=studentId?await one(db,`SELECT count(*) AS done FROM sessions s JOIN enrollments e ON e.id=s.enrollment_id LEFT JOIN class_meetings cm ON cm.id=s.class_meeting_id WHERE e.student_id=?${sessionScope} AND s.status='done'`,sessionArgs):{done:0};
 const finance=studentId?await one(db,`SELECT coalesce(sum(CASE WHEN i.status IN ('unpaid','pending') THEN i.amount-coalesce((SELECT sum(p.amount) FROM invoice_payments p WHERE p.invoice_id=i.id),0) ELSE 0 END),0) AS outstanding,coalesce(sum(CASE WHEN i.status='void' THEN 0 WHEN i.status='paid' AND NOT EXISTS(SELECT 1 FROM invoice_payments p WHERE p.invoice_id=i.id) THEN i.amount ELSE coalesce((SELECT sum(p.amount) FROM invoice_payments p WHERE p.invoice_id=i.id),0) END),0) AS paid,sum(CASE WHEN i.status='pending' THEN 1 ELSE 0 END) AS pending,count(CASE WHEN i.status='paid' THEN 1 END) AS paid_count FROM invoices i JOIN enrollments e ON e.id=i.enrollment_id WHERE e.student_id=?${teacherScope}`,args):{outstanding:0,paid:0,pending:0,paid_count:0};
 return {user:{id:m.id,loginId:m.login_id,name:m.name,email:m.contact_email,phone:m.phone,avatar:m.avatar_data||null,role:m.role},students,selected,enrollments,sessions,requests,invoices:invoices.map(i=>({...i,paid_amount:i.status==='paid'&&!i.recorded_amount?i.amount:i.recorded_amount,payment_history:invoicePayments.filter(p=>p.invoice_id===i.id),order:orders.find(o=>o.invoice_id===i.id)||null})),results:withQuestionCounts(results),tryouts,members,readMaterials:reads.map(r=>r.material_id),settings:settings||{id:'org',name:'Abdiajar',payment_instructions:'',support_url:'https://abdiajar.framer.ai/',revision:0},audit:logs,notifications,activeExam:active?attemptView(active):null,programs:catalog,school,materials,summary,finance,payments:{enabled:false,automatic:false,production:false,mode:'manual'},serverNow:Date.now()};
}
export async function handleApi(request,env){try{
 const url=new URL(request.url),parts=url.pathname.replace(/^\/api\/?/,'').split('/').filter(Boolean);const method=request.method,notification=method==='POST'&&parts.join('/')==='payments/midtrans/notification';
 if(!['GET','POST','PATCH','DELETE'].includes(method))fail(405,'Metode tidak didukung.');
 if(method!=='GET'){if(!notification&&(request.headers.get('origin')!==url.origin||request.headers.get('sec-fetch-site')==='cross-site'))fail(403,'Permintaan harus berasal dari aplikasi Abdiajar.','csrf');if(!request.headers.get('content-type')?.startsWith('application/json'))fail(415,'Gunakan format JSON.');}
 if(!env.DB)fail(503,'Database belum tersedia. Hubungi admin.','database_unavailable');const db=env.DB.withSession?env.DB.withSession('first-primary'):env.DB;
 let b={};if(method!=='GET'){const raw=await request.text();if(raw.length>60000)fail(413,'Data terlalu besar.');try{b=JSON.parse(raw);}catch{fail(400,'Data JSON tidak valid.');}if(!b||typeof b!=='object'||Array.isArray(b))fail(400,'Isi permintaan tidak valid.');}
 if(notification)fail(410,'Pembayaran otomatis dinonaktifkan. Pembayaran dicatat manual oleh admin.','manual_payments_only');
 if(parts[0]==='auth')return await authRoute(db,request,env,parts,b);const m=await member(db,request,env);
 if(method==='GET'&&parts[0]==='bootstrap')return json(await bootstrap(db,m,url,env));
 if(method==='GET'&&parts[0]==='teacher-progress'){
  if(m.role!=='teacher')fail(403,'Hanya pengajar yang dapat melihat perkembangan kelas.','forbidden');
  const [classes,students,attendance,tryouts,results]=await Promise.all([
   all(db,"SELECT id,name,kind,status FROM tutoring_classes WHERE teacher_id=? ORDER BY status,name LIMIT 500",[m.id]),
   all(db,"SELECT DISTINCT e.class_id,s.id AS student_id,s.name AS student_name FROM enrollments e JOIN tutoring_classes c ON c.id=e.class_id JOIN students s ON s.id=e.student_id WHERE c.teacher_id=? AND e.closed_at IS NULL AND e.status IN ('active','paused') AND s.active=1 ORDER BY s.name",[m.id]),
   all(db,"SELECT e.class_id,e.student_id,s.attendance,count(*) AS total FROM sessions s JOIN enrollments e ON e.id=s.enrollment_id JOIN tutoring_classes c ON c.id=e.class_id WHERE c.teacher_id=? AND s.status<>'cancelled' AND s.attendance<>'unrecorded' GROUP BY e.class_id,e.student_id,s.attendance",[m.id]),
   all(db,"SELECT t.id,t.class_id,t.title,t.active,t.created_at FROM teacher_tryouts t JOIN tutoring_classes c ON c.id=t.class_id WHERE c.teacher_id=? ORDER BY t.created_at DESC LIMIT 500",[m.id]),
   all(db,"SELECT t.id AS tryout_id,t.class_id,a.id AS attempt_id,a.student_id,s.name AS student_name,a.score,a.correct,a.submitted FROM attempts a JOIN teacher_tryouts t ON a.type=('tryout:'||t.id) JOIN tutoring_classes c ON c.id=t.class_id JOIN students s ON s.id=a.student_id WHERE c.teacher_id=? AND a.status='submitted' AND EXISTS(SELECT 1 FROM enrollments e WHERE e.class_id=t.class_id AND e.student_id=a.student_id) ORDER BY a.submitted DESC LIMIT 3000",[m.id])
  ]);
  return json({classes,students,attendance,tryouts,results});
 }
 if(method==='PATCH'&&parts[0]==='notifications'&&parts.length===2)return json(await markNotificationRead(db,m,parts[1]));
 const result=await mutateOrRead({db,m,env,url,method,parts,b});return json(result);
 }catch(error){if(error instanceof ApiError)return json({error:error.message,code:error.code},error.status);const message=String(error?.message||'');if(/schedule collision|capacity exceeded|Meeting package mismatch|Fee attendance is not eligible|immutable/i.test(message))return json({error:/schedule collision/i.test(message)?'Jadwal bertabrakan dengan pertemuan siswa atau pengajar lain.':/Class capacity/i.test(message)?'Kapasitas kelas sudah penuh.':/Package capacity/i.test(message)?'Seluruh sesi paket sudah dijadwalkan atau selesai.':'Data pertemuan atau fee telah berubah dan terkunci. Muat ulang sebelum mencoba lagi.',code:'conflict'},409);if(/UNIQUE constraint.*student_active_email_unique/i.test(message))return json({error:'Akun siswa ini sudah terhubung ke murid aktif lain. Gunakan akun siswa yang berbeda.',code:'student_account_in_use'},409);if(/UNIQUE constraint.*auth_login_ids\.login_id/i.test(message))return json({error:'ID login sudah digunakan. Pilih ID yang berbeda.',code:'conflict'},409);if(/UNIQUE constraint|unique constraint/i.test(message))return json({error:'Data sudah ada atau perubahan sedang diproses. Muat ulang untuk melihat keadaan terbaru.',code:'conflict'},409);console.error('Abdiajar API error:',error?.name||'Error',message.replace(/Bearer\s+\S+/g,'[redacted]').slice(0,300));return json({error:'Perubahan belum dapat diproses. Coba lagi; data sebelumnya tetap tersimpan.',code:'server_error'},500);}}
async function guarded(db,m,sql,args,action,entity,description,message='Data berubah di perangkat lain. Muat ulang lalu coba lagi.'){
 const log=stmt(db,'INSERT INTO audit_log(id,member_id,action,entity_id,description,created_at) SELECT ?,?,?,?,?,? WHERE changes()>0',[id(),m.id,action,entity,description,stamp()]);
 const result=await db.batch([stmt(db,sql,args),log]);if(!changed(result[0]))fail(409,message,'conflict');return {ok:true,id:entity};
}
const commandId=b=>{if(b.id!==undefined&&!/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(b.id))fail(400,'Identitas permintaan tidak valid.');return b.id||id();};
async function mutateOrRead({db,m,env,url,method,parts,b}){
 const [resource,entity,sub]=parts;
 const operational=await schoolRoute({db,m,env,url,method,parts,b});if(operational!==null)return operational;
 if(resource==='tryouts'){
  if(!['admin','teacher'].includes(m.role))fail(403,'Hanya admin dan pengajar yang dapat membuat dan mengelola tryout.','forbidden');
  if(method==='POST'&&!entity){const classRow=await one(db,`SELECT id FROM tutoring_classes WHERE id=? AND status='active'${m.role==='teacher'?' AND teacher_id=?':''}`,m.role==='teacher'?[b.classId,m.id]:[b.classId]);if(!classRow)fail(403,m.role==='teacher'?'Pilih kelas aktif yang Anda ajar.':'Pilih kelas aktif.','forbidden');const key=commandId(b),title=text(b.title,'Judul tryout',160),duration=integer(b.duration,'Durasi',5,180),questions=tryoutQuestions(b.questions);await run(db,'INSERT INTO teacher_tryouts(id,teacher_id,class_id,title,duration,questions_json,created_at) VALUES(?,?,?,?,?,?,?)',[key,m.id,classRow.id,title,duration,JSON.stringify(questions),stamp()]);await audit(db,m,'tryout.create',key,`Tryout ${title} diterbitkan untuk kelas.`);return {ok:true,id:key};}
  if(method==='PATCH'&&entity){const t=await one(db,`SELECT * FROM teacher_tryouts WHERE id=?${m.role==='teacher'?' AND teacher_id=?':''}`,m.role==='teacher'?[entity,m.id]:[entity]);if(!t)fail(404,'Tryout tidak ditemukan.');const active=b.active===true?1:b.active===false?0:null;if(active===null)fail(400,'Status tryout tidak valid.');await run(db,'UPDATE teacher_tryouts SET active=? WHERE id=?',[active,t.id]);await audit(db,m,active?'tryout.publish':'tryout.pause',t.id,active?'Tryout diterbitkan.':'Tryout dijeda.');return {ok:true};}
 }
 if(resource==='enrollments'&&method==='POST'&&sub==='renew')return renewPackage(db,m,entity,b);
 if(resource==='profile'&&method==='PATCH'){
  const name=b.name===undefined?m.name:text(b.name,'Nama',100),number=b.phone===undefined?m.phone:phone(b.phone),address=b.email===undefined?m.contact_email:email(typeof b.email==='string'?b.email.trim():b.email),avatar=b.avatar===undefined?m.avatar_data:profileAvatar(b.avatar);
  await run(db,'UPDATE members SET name=?,phone=?,contact_email=?,avatar_data=? WHERE id=?',[name,number,address,avatar,m.id]);
  return {ok:true};
 }
 if(resource==='students'){
  if(method==='PATCH'&&sub==='contact'){
   requireAdmin(m);const s=await studentAccess(db,m,entity),account=await one(db,"SELECT id FROM members WHERE email=? AND role='student' AND active=1",[s.student_email]);if(!account)fail(409,'Tautkan akun siswa yang aktif terlebih dahulu.');const number=phone(b.phone);if(!number)fail(400,'Isi nomor WhatsApp siswa.');
   const result=await guarded(db,m,"UPDATE members SET phone=? WHERE id=? AND role='student' AND active=1 AND EXISTS(SELECT 1 FROM students WHERE id=? AND student_email=members.email)",[number,account.id,s.id],'student.contact',s.id,'Nomor WhatsApp siswa diperbarui dari menu Siswa.');return {...result,memberId:account.id,phone:number};
  }
  if(method==='POST'){
   requireAdmin(m);const key=commandId(b);const existing=await one(db,'SELECT id,student_email FROM students WHERE id=?',[key]);if(existing){const member=b.createAccount?await one(db,"SELECT m.id,l.login_id FROM members m JOIN auth_login_ids l ON l.member_id=m.id WHERE m.email=? AND m.role='student'",[existing.student_email]):null;return {id:key,...(member?{memberId:member.id,loginId:member.login_id}:{})};}
   if(b.createAccount===true){
    const name=text(b.name,'Nama siswa',100),grade=text(b.grade,'Jenjang',30),school=text(b.school||'','Sekolah',150,false),identifier=loginId(b.loginId),number=phone(b.phone),memberId='student-'+key,accountKey='member:'+memberId,passwordHash=b.password?await hashPassword(b.password):null;
    await db.batch([stmt(db,"INSERT INTO members(id,email,contact_email,phone,name,role,created_at) VALUES(?,?,NULL,?,?,'student',?)",[memberId,accountKey,number,name,stamp()]),stmt(db,'INSERT INTO auth_login_ids(member_id,login_id) VALUES(?,?)',[memberId,identifier]),stmt(db,'INSERT INTO students(id,name,grade,school,student_email,created_at) VALUES(?,?,?,?,?,?)',[key,name,grade,school,accountKey,stamp()]),...(passwordHash?[stmt(db,'INSERT INTO auth_credentials(member_id,password_hash,version,updated_at) VALUES(?,?,1,?)',[memberId,passwordHash,Date.now()])]:[]),auditStatement(db,m,'student.create-with-account',key,'Profil dan akun siswa dibuat bersama: '+name)]);
    return {id:key,memberId,loginId:identifier};
   }
   const n=text(b.name,'Nama murid',100),g=text(b.grade,'Jenjang',30),school=text(b.school||'','Sekolah',150,false),se=await studentAccountKey(db,b.studentEmail);
   const automatic=se?await one(db,"SELECT id,revision FROM students WHERE student_email=? AND grade='Belum diisi' AND id LIKE 'account-%' AND NOT EXISTS(SELECT 1 FROM enrollments WHERE student_id=students.id)",[se]):null;
   if(automatic){await guarded(db,m,'UPDATE students SET name=?,grade=?,school=?,revision=revision+1 WHERE id=? AND revision=?',[n,g,school,automatic.id,automatic.revision],'student.update',automatic.id,'Profil siswa otomatis dilengkapi.');return {id:automatic.id};}
   await ensureStudentAccountUnique(db,se);
   const statements=[stmt(db,'INSERT INTO students(id,name,grade,school,student_email,created_at) VALUES(?,?,?,?,?,?)',[key,n,g,school,se,stamp()])];
   if(se)statements.push(...await studentAccountStatements(db,se,n,new Set()));
   statements.push(auditStatement(db,m,'student.create',key,`Murid ditambahkan: ${n}`));await db.batch(statements);return {id:key};
  }
  if(method==='PATCH'){
   const s=await studentAccess(db,m,entity);const rev=revision(b);
   if(b.goal!==undefined){const goal=integer(b.goal,'Target belajar',1,14);return guarded(db,m,'UPDATE students SET goal=?,revision=revision+1 WHERE id=? AND revision=?',[goal,s.id,rev],'student.goal',s.id,'Target belajar diperbarui.');}
   requireAdmin(m);const active=b.active===false?0:1;
   if(!active){const open=await one(db,"SELECT (SELECT count(*) FROM sessions ss JOIN enrollments e ON e.id=ss.enrollment_id WHERE e.student_id=? AND ss.status='scheduled' AND ss.date>=?) + (SELECT count(*) FROM invoices i JOIN enrollments e ON e.id=i.enrollment_id WHERE e.student_id=? AND i.status IN ('unpaid','pending')) + (SELECT count(*) FROM attempts WHERE student_id=? AND status='active') AS n",[s.id,today(),s.id,s.id]);if(open.n)fail(409,'Selesaikan jadwal, latihan aktif, dan tagihan sebelum mengarsipkan murid.');}
   const n=text(b.name,'Nama murid',100),g=text(b.grade,'Jenjang',30),school=text(b.school||'','Sekolah',150,false),se=await studentAccountKey(db,b.studentEmail);
   if(active)await ensureStudentAccountUnique(db,se,s.id);
   const result=await guarded(db,m,'UPDATE students SET name=?,grade=?,school=?,student_email=?,active=?,revision=revision+1 WHERE id=? AND revision=?',[n,g,school,se,active,s.id,rev],'student.update',s.id,active?'Profil murid diperbarui.':'Murid diarsipkan.');
   const statements=se?await studentAccountStatements(db,se,n,new Set()):[];if(statements.length)await db.batch(statements);return result;
  }
 }
 if(resource==='members'){
  requireAdmin(m);
  if(method==='POST'){
   const address=email(typeof b.email==='string'?b.email.trim():b.email),number=phone(b.phone),name=text(b.name,'Nama',100),role=choice(b.role,accountRoles,'Peran'),key=commandId(b),identifier=b.loginId===undefined&&address?await availableLoginId(db,address):loginId(b.loginId),passwordHash=b.password?await hashPassword(b.password):null;
   await db.batch([stmt(db,'INSERT INTO members(id,email,contact_email,phone,name,role,created_at) VALUES(?,?,?,?,?,?,?)',[key,address||'member:'+key,address,number,name,role,stamp()]),stmt(db,'INSERT INTO auth_login_ids(member_id,login_id) VALUES(?,?)',[key,identifier]),...(role==='student'?[accountStudent(db,key,name,address||'member:'+key)]:[]),...(passwordHash?[stmt(db,'INSERT INTO auth_credentials(member_id,password_hash,version,updated_at) VALUES(?,?,1,?)',[key,passwordHash,Date.now()])]:[]),auditStatement(db,m,'member.create',key,`Akses ${role} ditambahkan: ${name}`)]);return {ok:true,id:key,loginId:identifier};
  }
  if(method==='PATCH'){
   if(entity===m.id)fail(409,'Gunakan Profil untuk mengubah nama sendiri. ID, peran, dan akses admin yang sedang dipakai tidak dapat diubah.');
   const target=await one(db,'SELECT m.*,l.login_id FROM members m JOIN auth_login_ids l ON l.member_id=m.id WHERE m.id=?',[entity]);if(!target||!accountRoles.includes(target.role))fail(404,'Akun tidak ditemukan.');
   const role=choice(b.role,accountRoles,'Peran'),active=b.active===false?0:1,identifier=b.loginId===undefined?target.login_id||await availableLoginId(db,target.email):loginId(b.loginId),address=b.email===undefined?target.contact_email:email(typeof b.email==='string'?b.email.trim():b.email),number=b.phone===undefined?target.phone:phone(b.phone);
   if(!active||!['admin','teacher'].includes(role)){const assigned=await one(db,"SELECT id FROM enrollments WHERE teacher_id=? AND status='active' UNION ALL SELECT id FROM class_meetings WHERE teacher_id=? AND status='scheduled' LIMIT 1",[entity,entity]);if(assigned)fail(409,'Alihkan kelas aktif pengajar ini sebelum mengubah aksesnya.');}
   await db.batch([stmt(db,'UPDATE members SET name=?,role=?,active=?,contact_email=?,phone=? WHERE id=?',[text(b.name,'Nama',100),role,active,address,number,entity]),stmt(db,'INSERT INTO auth_login_ids(member_id,login_id) VALUES(?,?) ON CONFLICT(member_id) DO UPDATE SET login_id=excluded.login_id',[entity,identifier]),stmt(db,'DELETE FROM auth_sessions WHERE member_id=?',[entity]),stmt(db,"UPDATE auth_tokens SET consumed_at=?,consume_nonce='revoked' WHERE member_id=? AND consumed_at IS NULL",[Date.now(),entity]),...(role==='student'&&active?[accountStudent(db,entity,text(b.name,'Nama',100),target.email)]:[]),auditStatement(db,m,'member.update',entity,'ID login, kontak, peran, atau status akun diperbarui.')]);return {ok:true,id:entity,loginId:identifier};
  }
  if(method==='DELETE'&&entity){
   if(entity===m.id)fail(409,'Akun admin yang sedang dipakai tidak dapat dihapus.');
   const target=await one(db,'SELECT m.id,m.name,m.role,l.login_id FROM members m JOIN auth_login_ids l ON l.member_id=m.id WHERE m.id=?',[entity]);
   if(!target||!accountRoles.includes(target.role))fail(404,'Akun tidak ditemukan.');
   if(['admin','teacher'].includes(target.role)){
    const assigned=await one(db,"SELECT id FROM tutoring_classes WHERE teacher_id=? AND status='active' UNION ALL SELECT id FROM enrollments WHERE teacher_id=? AND status='active' UNION ALL SELECT id FROM class_meetings WHERE teacher_id=? AND status='scheduled' LIMIT 1",[entity,entity,entity]);
    if(assigned)fail(409,'Alihkan kelas dan pertemuan aktif pengajar ini sebelum menghapus akunnya.');
   }
   await db.batch([
    stmt(db,"UPDATE members SET active=0,email=?,contact_email=NULL,phone='',user_id=NULL WHERE id=?",['deleted:'+entity,entity]),
    stmt(db,'DELETE FROM auth_sessions WHERE member_id=?',[entity]),
    stmt(db,'DELETE FROM auth_tokens WHERE member_id=?',[entity]),
    stmt(db,'DELETE FROM auth_credentials WHERE member_id=?',[entity]),
    stmt(db,'DELETE FROM auth_login_ids WHERE member_id=?',[entity]),
    auditStatement(db,m,'member.delete',entity,'Akses akun dihapus: '+target.name),
   ]);
   return {ok:true,id:entity};
  }
 }
 if(resource==='enrollments'){
  if(method==='POST'){
   const student=await studentAccess(db,m,text(b.studentId,'Murid',100));if(!student.active)fail(409,'Murid sedang diarsipkan.');const p=await one(db,'SELECT * FROM courses WHERE id=? AND active=1',[b.programId]);if(!p)fail(400,'Program tidak ditemukan.');
   if(m.role==='teacher')fail(403,'Penugasan kelas diatur oleh admin.','forbidden');const admin=m.role==='admin';const teacherId=admin?await ensureTeacher(db,b.teacherId):null;
   if(await one(db,"SELECT id FROM enrollments WHERE student_id=? AND program_id=? AND status IN ('requested','active') AND closed_at IS NULL",[student.id,p.id]))fail(409,'Siswa sudah memiliki paket kursus ini. Gunakan Kursus & Kelas untuk kelas lain atau perpanjangan paket.');
   const sizes=readPackageSizes(p.package_sizes),key=commandId(b);const total=admin?resolvePackageTotal(b,sizes):(sizes.includes(8)?8:sizes[0]||8),rate=admin?integer(b.rate,'Tarif per sesi',0,10000000):0;
   return guarded(db,m,'INSERT INTO enrollments(id,student_id,program_id,teacher_id,total,rate,status,created_at) VALUES(?,?,?,?,?,?,?,?)',[key,student.id,p.id,teacherId,total,rate,admin?'active':'requested',stamp()],'enrollment.create',key,admin?'Kelas ditambahkan.':'Pengajuan kelas baru diterima.');
  }
  if(method==='PATCH'){
   requireAdmin(m);const e=await enrollmentAccess(db,m,entity);if(e.class_id&&await one(db,'SELECT id FROM tutoring_classes WHERE id=? AND meeting_total IS NOT NULL',[e.class_id]))fail(409,'Jumlah pertemuan mengikuti kelas.');if(e.cycle>1||e.class_id&&!e.class_id.startsWith('legacy-'))fail(409,'Kelola penugasan dan paket ini melalui Kursus & Kelas.');const teacherId=await ensureTeacher(db,b.teacherId),total=integer(b.total,'Jumlah pertemuan',1,200),rate=integer(b.rate,'Tarif per sesi',0,10000000),status=choice(b.status,['active','paused'],'Status kelas');
   if(status==='active'&&!await one(db,'SELECT id FROM courses WHERE id=? AND active=1',[e.program_id]))fail(409,'Aktifkan kursus sebelum mengaktifkan paket.');
   const usage=await one(db,"SELECT (SELECT count(*) FROM sessions WHERE enrollment_id=? AND status='done') AS completed,(SELECT coalesce(sum(quantity),0) FROM invoices WHERE enrollment_id=? AND status<>'void') AS billed",[e.id,e.id]);if(total<usage.completed||total<usage.billed)fail(409,'Jumlah pertemuan tidak boleh lebih kecil dari sesi selesai atau sesi yang sudah ditagihkan.');
   const scheduled=await one(db,"SELECT id FROM sessions WHERE enrollment_id=? AND status='scheduled' AND closed_at IS NULL LIMIT 1",[e.id]);if(scheduled&&(status==='paused'||e.teacher_id!==teacherId))fail(409,'Selesaikan atau batalkan jadwal aktif sebelum mengganti pengajar atau menjeda kelas.');
   return guarded(db,m,'UPDATE enrollments SET teacher_id=?,total=?,rate=?,status=?,revision=revision+1 WHERE id=? AND revision=?',[teacherId,total,rate,status,e.id,revision(b)],'enrollment.update',e.id,'Pengajar, paket, atau tarif kelas diperbarui.');
  }
 }
 if(resource==='sessions'){
  requireStaff(m);
  if(method==='POST'){
   const e=await enrollmentAccess(db,m,b.enrollmentId,{active:true,staff:true}),s=scheduleInput(b),key=commandId(b);if(e.class_id&&!e.class_id.startsWith('legacy-'))fail(409,'Tambahkan jadwal melalui Pertemuan Kelas agar seluruh peserta ikut tercatat.');
   return guarded(db,m,`INSERT INTO sessions(id,enrollment_id,date,time,duration,mode,meeting,location,note,created_by,created_at) SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE ${collisionClause}`,[key,e.id,s.date,s.time,s.duration,s.mode,s.meeting,s.location,s.note,m.id,stamp(),...collisionArgs(e,s)],'session.create',key,'Jadwal belajar ditambahkan.','Jadwal bertabrakan dengan sesi murid atau pengajar lain.');
  }
  if(method==='PATCH'){
   const s=await sessionAccess(db,m,entity,{staff:true}),e=s.enrollment,rev=revision(b);
   if(s.closed_at&&s.status!=='done')fail(409,'Pertemuan sudah ditutup. Riwayat absensi tidak dapat diubah.');
   if(s.class_meeting_id&&!s.class_meeting_id.startsWith('legacy-')&&['edit','cancel','restore'].includes(b.action))fail(409,'Atur jadwal bersama melalui Pertemuan Kelas.');
   if(['attendance','complete','journal'].includes(b.action)&&(m.role!=='teacher'||s.actual_teacher_id!==m.id))fail(403,'Absensi dan laporan hanya dapat diisi oleh pengajar yang ditugaskan. Admin hanya memantau.','forbidden');
   if(b.action==='attendance'){
    const a=attendanceInput(b,s);
    return guarded(db,m,"UPDATE sessions SET attendance=?,attendance_note=?,attendance_at=?,attendance_by=?,revision=revision+1 WHERE id=? AND revision=? AND status<>'cancelled'",[a.status,a.note,stamp(),m.id,s.id,rev],'session.attendance',s.id,'Absensi siswa dicatat oleh pengajar yang ditugaskan.');
   }
   if(b.action==='complete'){
    if(wibTimestamp(s.date,s.time)+s.duration*60000>Date.now())fail(409,'Sesi baru dapat diselesaikan setelah waktu belajarnya berakhir.');
    const a=attendanceInput({...b,attendance:b.attendance||(s.attendance==='unrecorded'?'present':s.attendance),attendanceNote:b.attendanceNote??s.attendance_note},s);if(!presentStatuses.includes(a.status))fail(409,'Siswa harus hadir atau terlambat untuk menyelesaikan sesi belajar.');const r=lessonReportInput(b,s),now=stamp();
    return guarded(db,m,"UPDATE sessions SET status='done',journal=?,report_topic=?,report_progress=?,report_homework=?,report_next=?,report_score=?,closed_at=?,report_at=?,report_by=?,attendance=?,attendance_note=?,attendance_at=coalesce(attendance_at,?),attendance_by=coalesce(attendance_by,?),completed_at=?,revision=revision+1 WHERE id=? AND revision=? AND status='scheduled'",[r.journal,r.topic,r.progress,r.homework,r.next,r.score,now,now,m.id,a.status,a.note,now,m.id,now,s.id,rev],'session.complete',s.id,'Absensi dan laporan harian diterbitkan; sesi selesai.');
   }
   if(b.action==='journal'){if(s.status!=='done')fail(409,'Laporan hanya dapat diubah untuk sesi yang selesai.');const r=lessonReportInput(b,s);return guarded(db,m,"UPDATE sessions SET journal=?,report_topic=?,report_progress=?,report_homework=?,report_next=?,report_score=?,report_at=?,report_by=?,revision=revision+1 WHERE id=? AND revision=? AND status='done'",[r.journal,r.topic,r.progress,r.homework,r.next,r.score,stamp(),m.id,s.id,rev],'session.journal',s.id,'Laporan harian pengajar diperbarui.');}
   if(b.action==='cancel')return guarded(db,m,"UPDATE sessions SET status='cancelled',revision=revision+1 WHERE id=? AND revision=? AND status='scheduled'",[s.id,rev],'session.cancel',s.id,'Sesi dibatalkan; riwayat tetap disimpan.');
   if(b.action==='restore'){
    if(!e.student_active||e.status!=='active')fail(409,'Aktifkan murid dan kelas terlebih dahulu.');if(wibTimestamp(s.date,s.time)<=Date.now())fail(409,'Jadwal yang telah lewat tidak dapat dipulihkan. Buat jadwal pengganti.');
    return guarded(db,m,`UPDATE sessions SET status='scheduled',revision=revision+1 WHERE id=? AND revision=? AND status='cancelled' AND ${collisionClause}`,[s.id,rev,...collisionArgs(e,s,s.id)],'session.restore',s.id,'Jadwal dipulihkan.','Jadwal sudah berubah atau bertabrakan dengan sesi lain.');
   }
   if(b.action==='edit'){
    if(s.attendance!=='unrecorded')fail(409,'Absensi sudah tercatat. Buat jadwal pengganti agar riwayat kehadiran tetap sesuai tanggalnya.');
    if(!e.student_active||e.status!=='active')fail(409,'Aktifkan murid dan kelas terlebih dahulu.');const next=scheduleInput(b);
    return guarded(db,m,`UPDATE sessions SET date=?,time=?,duration=?,mode=?,meeting=?,location=?,note=?,revision=revision+1 WHERE id=? AND revision=? AND status='scheduled' AND ${collisionClause}`,[next.date,next.time,next.duration,next.mode,next.meeting,next.location,next.note,s.id,rev,...collisionArgs(e,next,s.id)],'session.update',s.id,'Jadwal diperbarui.','Jadwal sudah berubah atau bertabrakan dengan sesi lain.');
   }
  }
 }
 if(resource==='requests'){
  if(method==='POST'){
   if(['teacher','admin'].includes(m.role))fail(400,'Pengajar dapat mengatur sesi langsung melalui Jadwal.');const e=await enrollmentAccess(db,m,b.enrollmentId,{active:true}),s=scheduleInput(b),key=commandId(b);if(e.class_id&&!e.class_id.startsWith('legacy-'))fail(409,'Jadwal kelas bersama diatur pengajar melalui Pertemuan Kelas.');let original=null;
   if(b.sessionId){original=await sessionAccess(db,m,b.sessionId);if(original.enrollment_id!==e.id||original.status!=='scheduled'||original.attendance!=='unrecorded')fail(409,'Jadwal asli tidak dapat diubah.');}
   return guarded(db,m,'INSERT INTO schedule_requests(id,enrollment_id,session_id,session_revision,date,time,duration,mode,reason,created_by,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)',[key,e.id,original?.id||null,original?.revision??null,s.date,s.time,s.duration,s.mode,text(b.reason,'Alasan pengajuan',1500),m.id,stamp()],'request.create',key,'Pengajuan jadwal diterima; jadwal asli tetap berlaku.');
  }
  if(method==='PATCH'){
   const r=await one(db,'SELECT * FROM schedule_requests WHERE id=?',[entity]);if(!r)fail(404,'Pengajuan tidak ditemukan.');const e=await enrollmentAccess(db,m,r.enrollment_id);if(r.status!=='pending')fail(409,'Pengajuan ini sudah ditindaklanjuti.');
   if(b.action==='withdraw'){if(r.created_by!==m.id&&m.role!=='admin')fail(403,'Anda tidak dapat menarik pengajuan orang lain.');return guarded(db,m,"UPDATE schedule_requests SET status='withdrawn',resolved_by=?,resolved_at=? WHERE id=? AND status='pending'",[m.id,stamp(),r.id],'request.withdraw',r.id,'Pengajuan ditarik.');}
   requireStaff(m);
   if(b.action==='reject')return guarded(db,m,"UPDATE schedule_requests SET status='rejected',resolved_by=?,resolved_at=? WHERE id=? AND status='pending'",[m.id,stamp(),r.id],'request.reject',r.id,'Pengajuan ditolak; jadwal asli tetap berlaku.');
   if(b.action==='approve'){
    if(e.status!=='active'||!e.student_active)fail(409,'Kelas atau murid sedang tidak aktif.');scheduleInput({...r,note:''});const key=r.session_id||`request-${r.id}`;let update;
    if(r.session_id){const original=await one(db,'SELECT * FROM sessions WHERE id=?',[r.session_id]);if(!original||original.status!=='scheduled'||original.revision!==r.session_revision)fail(409,'Jadwal asli sudah berubah. Tolak pengajuan ini dan minta pengajuan baru.');
     update=stmt(db,`UPDATE sessions SET date=?,time=?,duration=?,mode=?,revision=revision+1 WHERE id=? AND revision=? AND status='scheduled' AND EXISTS(SELECT 1 FROM schedule_requests WHERE id=? AND status='pending') AND ${collisionClause}`,[r.date,r.time,r.duration,r.mode,key,r.session_revision,r.id,...collisionArgs(e,r,key)]);
    }else update=stmt(db,`INSERT INTO sessions(id,enrollment_id,date,time,duration,mode,note,created_by,created_at) SELECT ?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM schedule_requests WHERE id=? AND status='pending') AND ${collisionClause}`,[key,e.id,r.date,r.time,r.duration,r.mode,r.reason,m.id,stamp(),r.id,...collisionArgs(e,r)]);
    const resolve=stmt(db,"UPDATE schedule_requests SET status='approved',resolved_by=?,resolved_at=? WHERE id=? AND status='pending' AND changes()>0",[m.id,stamp(),r.id]);const log=stmt(db,'INSERT INTO audit_log(id,member_id,action,entity_id,description,created_at) SELECT ?,?,?,?,?,? WHERE changes()>0',[id(),m.id,'request.approve',r.id,'Pengajuan disetujui dan jadwal diperbarui.',stamp()]);const result=await db.batch([update,resolve,log]);if(!changed(result[0]))fail(409,'Waktu pengajuan bertabrakan dengan sesi murid atau pengajar.','conflict');return {ok:true,id:key};
   }
  }
 }
 if(resource==='invoices'){
  if(method==='POST'){
   if(b.totalAmount!==undefined){requireAdmin(m);const e=await enrollmentAccess(db,m,b.enrollmentId);if(!e.class_id||e.closed_at||e.status!=='active'||!e.student_active)fail(409,'Pilih siswa dengan kelas aktif.');const course=await one(db,'SELECT name FROM tutoring_classes WHERE id=?',[e.class_id]);if(!course)fail(404,'Kelas tidak ditemukan.');const amount=integer(b.totalAmount,'Total biaya kelas',1,1000000000),key=commandId(b),number='INV-'+today().slice(0,7).replace('-','')+'-'+key.slice(0,8).toUpperCase();return guarded(db,m,"INSERT INTO invoices(id,number,enrollment_id,title,quantity,rate,amount,billing_kind,due,period,created_by,created_at) SELECT ?,?,?,?,?,?,?, 'class',?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM invoices WHERE enrollment_id=? AND status<>'void')",[key,number,e.id,'Biaya kelas '+course.name,1,amount,amount,validDate(b.due),'Biaya kelas',m.id,stamp(),e.id],'invoice.create',key,'Tagihan total biaya kelas dibuat.','Kelas ini sudah memiliki tagihan aktif. Buka tagihan yang ada untuk mencatat cicilan.');}
   requireAdmin(m);const e=await enrollmentAccess(db,m,b.enrollmentId);const quantity=integer(b.quantity,'Jumlah sesi',1,200);const rate=b.studentRate===undefined?e.rate:integer(b.studentRate,'Tarif siswa per pertemuan',1,10000000);if(rate<=0)fail(409,'Isi tarif siswa sebelum membuat tagihan.');const key=commandId(b),number='INV-'+today().slice(0,7).replace('-','')+'-'+key.slice(0,8).toUpperCase();
   const sql="INSERT INTO invoices(id,number,enrollment_id,title,quantity,rate,amount,due,period,created_by,created_at) SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE ?+(SELECT coalesce(sum(quantity),0) FROM invoices WHERE enrollment_id=? AND status<>'void')<=?";
   return guarded(db,m,sql,[key,number,e.id,text(b.title,'Judul tagihan',150),quantity,rate,quantity*rate,validDate(b.due),text(b.period,'Periode',50),m.id,stamp(),quantity,e.id,e.total],'invoice.create',key,'Tagihan siswa dibuat dengan tarif yang dicatat admin.','Jumlah sesi melebihi paket yang belum ditagihkan. Perbarui paket untuk perpanjangan.');
  }
  if(method==='PATCH'){
   const i=await one(db,'SELECT * FROM invoices WHERE id=?',[entity]);if(!i)fail(404,'Tagihan tidak ditemukan.');await enrollmentAccess(db,m,i.enrollment_id);const rev=revision(b);
   if(i.billing_kind==='class'&&['confirm','verify','reject'].includes(b.action))fail(400,'Tagihan kelas dicatat melalui cicilan oleh admin.');
   if(b.action==='confirm'){
    requireAdmin(m);const open=await one(db,"SELECT id FROM payment_orders WHERE invoice_id=? AND status IN ('creating','pending')",[i.id]);if(open)fail(409,'Masih ada pembayaran online aktif. Periksa statusnya sebelum mengonfirmasi manual.');
    return guarded(db,m,"UPDATE invoices SET status='pending',reference=?,method=?,note='',revision=revision+1 WHERE id=? AND revision=? AND status='unpaid'",[text(b.reference,'Referensi pembayaran',150),choice(b.method,['Transfer bank','Tunai','Dompet digital'],'Metode pembayaran'),i.id,rev],'invoice.confirm',i.id,'Konfirmasi pembayaran diterima; belum dinyatakan lunas.');
   }
   requireAdmin(m);
   if(b.action==='record-payment'){
    const paidOn=validDate(b.paidOn);if(paidOn>today())fail(400,'Tanggal pembayaran tidak boleh di masa depan.');
    if(i.billing_kind==='class'||b.amount!==undefined){const paid=await one(db,'SELECT coalesce(sum(amount),0) AS amount FROM invoice_payments WHERE invoice_id=?',[i.id]),remaining=i.amount-paid.amount,amount=integer(b.amount,'Jumlah cicilan',1,1000000000);if(i.status==='paid'||i.status==='void'||amount>remaining)fail(409,'Jumlah pembayaran melebihi sisa tagihan atau tagihan sudah selesai.');const key=commandId(b),reference=text(b.reference||'','Referensi pembayaran',200,false),paymentMethod=choice(b.method,['Transfer bank','Tunai','Dompet digital'],'Metode pembayaran');const result=await db.batch([stmt(db,"UPDATE invoices SET status=?,paid_on=?,paid_at=?,reference=?,method=?,revision=revision+1 WHERE id=? AND revision=? AND status IN ('unpaid','pending') AND ?<=(amount-coalesce((SELECT sum(amount) FROM invoice_payments WHERE invoice_id=?),0))",[amount===remaining?'paid':'unpaid',amount===remaining?paidOn:null,amount===remaining?stamp():null,reference,paymentMethod,i.id,rev,amount,i.id]),stmt(db,'INSERT INTO invoice_payments(id,invoice_id,amount,paid_on,method,reference,created_by,created_at) SELECT ?,?,?,?,?,?,?,? WHERE changes()>0',[key,i.id,amount,paidOn,paymentMethod,reference,m.id,stamp()]),stmt(db,'INSERT INTO audit_log(id,member_id,action,entity_id,description,created_at) SELECT ?,?,?,?,?,? WHERE changes()>0',[id(),m.id,'invoice.manual-payment',i.id,amount===remaining?'Tagihan kelas lunas.':'Cicilan tagihan kelas dicatat.',stamp()])]);if(!changed(result[0]))fail(409,'Tagihan berubah. Muat ulang lalu catat pembayaran lagi.','conflict');return {ok:true,id:i.id,paymentId:key,remaining:remaining-amount};}
    return guarded(db,m,"UPDATE invoices SET status='paid',paid_on=?,paid_at=?,reference=?,method=?,revision=revision+1 WHERE id=? AND revision=? AND status IN ('unpaid','pending')",[paidOn,stamp(),text(b.reference||'','Referensi pembayaran',200,false),choice(b.method,['Transfer bank','Tunai','Dompet digital'],'Metode pembayaran'),i.id,rev],'invoice.manual-payment',i.id,'Penerimaan pembayaran manual dicatat oleh admin.');
   }
   if(b.action==='verify')return guarded(db,m,"UPDATE invoices SET status='paid',paid_at=?,revision=revision+1 WHERE id=? AND revision=? AND status='pending'",[stamp(),i.id,rev],'invoice.verify',i.id,'Pembayaran diverifikasi lunas oleh admin.');
   if(b.action==='reject')return guarded(db,m,"UPDATE invoices SET status='unpaid',note=?,revision=revision+1 WHERE id=? AND revision=? AND status='pending'",[text(b.reason,'Alasan penolakan',500),i.id,rev],'invoice.reject',i.id,'Konfirmasi ditolak; tagihan dapat dikonfirmasi ulang.');
   if(b.action==='void'){const open=await one(db,"SELECT id FROM payment_orders WHERE invoice_id=? AND status IN ('creating','pending')",[i.id]);if(open)fail(409,'Pembayaran online masih aktif. Tunggu status final sebelum membatalkan tagihan.');if(await one(db,'SELECT id FROM invoice_payments WHERE invoice_id=? LIMIT 1',[i.id]))fail(409,'Tagihan yang sudah menerima cicilan tidak dapat dibatalkan.');return guarded(db,m,"UPDATE invoices SET status='void',note=?,revision=revision+1 WHERE id=? AND revision=? AND status='unpaid' AND NOT EXISTS(SELECT 1 FROM invoice_payments WHERE invoice_id=?)",[text(b.reason,'Alasan pembatalan',500),i.id,rev,i.id],'invoice.void',i.id,'Tagihan dibatalkan tanpa menghapus riwayat.');}
  }
 }
 if(resource==='attempts'){
  if(method==='POST'&&!entity){
   if(m.role!=='student')fail(403,'Hanya siswa yang dapat mengerjakan tryout.','forbidden');const s=await studentAccess(db,m,b.studentId);if(!s.active)fail(409,'Murid sedang diarsipkan.');const type=String(b.type||'');let questions,duration;if(type.startsWith('tryout:')){const t=await one(db,"SELECT t.* FROM teacher_tryouts t JOIN tutoring_classes c ON c.id=t.class_id JOIN enrollments e ON e.class_id=c.id WHERE t.id=? AND t.active=1 AND c.status='active' AND e.student_id=? AND e.status='active' AND e.closed_at IS NULL",[type.slice(7),s.id]);if(!t)fail(403,'Tryout tidak tersedia untuk kelas Anda.','forbidden');questions=t.questions_json;duration=t.duration;}else{choice(type,Object.keys(QUESTION_BANK),'Paket latihan');questions=JSON.stringify(QUESTION_BANK[type]);duration=type==='matematika'?75:45;}const old=await one(db,"SELECT * FROM attempts WHERE user_id=? AND status='active'",[m.user_id]);if(old){if(old.deadline<=Date.now())await finalize(db,old);else return {attempt:attemptView(old),resumed:true};}
   const key=commandId(b),started=Date.now(),deadline=started+duration*60000;
   await run(db,'INSERT INTO attempts(id,user_id,student_id,type,started,deadline,questions_json) VALUES(?,?,?,?,?,?,?)',[key,m.user_id,s.id,type,started,deadline,questions]);return {attempt:attemptView(await one(db,'SELECT * FROM attempts WHERE id=?',[key]))};
  }
  if(method==='GET'&&entity)return {attempt:attemptView(await attemptAccess(db,m,entity))};
  if(method==='PATCH'&&entity){let a=await attemptAccess(db,m,entity);if(a.status==='submitted')return {attempt:attemptView(a)};const v=validateAnswers(a.type,b.answers,b.flags,b.current,questionsFor(a));const rev=revision(b);
   const result=await run(db,"UPDATE attempts SET answers=?,flags=?,current=?,revision=revision+1 WHERE id=? AND user_id=? AND revision=? AND status='active' AND deadline>?",[JSON.stringify(v.answers),JSON.stringify(v.flags),v.current,a.id,m.user_id,rev,Date.now()]);if(!changed(result)){a=await attemptAccess(db,m,a.id);if(a.status==='submitted')return {attempt:attemptView(a)};fail(409,'Latihan telah berubah di perangkat lain. Jawaban terbaru akan dimuat.','exam_conflict');}return {attempt:attemptView(await one(db,'SELECT * FROM attempts WHERE id=?',[a.id]))};
  }
  if(method==='POST'&&sub==='submit'){let a=await attemptAccess(db,m,entity);if(a.status==='active'&&a.deadline<=Date.now())a=await finalize(db,a);if(a.status==='active'&&b.revision!==a.revision)fail(409,'Simpan jawaban terakhir sebelum mengirim.','exam_conflict');if(a.status==='active'){const missing=unansweredQuestionNumbers(questionsFor(a),JSON.parse(a.answers));if(missing.length)fail(409,`Jawab semua soal sebelum mengirim. Masih ada ${missing.length} soal belum lengkap.`,'incomplete_exam');}const wasActive=a.status==='active';a=await finalize(db,a);if(wasActive&&a.type.startsWith('tryout:'))await audit(db,m,'tryout.submit',a.student_id,'Siswa menyelesaikan tryout pengajar.');return {attempt:attemptView(a)};}
 }
 if(resource==='results'&&method==='GET'){
  const a=await one(db,'SELECT a.*,s.name,s.school FROM attempts a JOIN students s ON s.id=a.student_id WHERE a.id=? AND a.status=\'submitted\'',[entity]);if(!a)fail(404,'Hasil latihan belum tersedia.');await studentAccess(db,m,a.student_id);return {result:attemptView(a)};
 }
 if(resource==='reads'&&method==='POST'){if(!materials.some(x=>x.id===b.materialId))fail(404,'Materi tidak ditemukan.');await run(db,'INSERT OR IGNORE INTO material_reads(user_id,material_id,created_at) VALUES(?,?,?)',[m.user_id,b.materialId,stamp()]);return {ok:true};}
 if(resource==='settings'&&method==='PATCH'){
  requireAdmin(m);const name=text(b.name,'Nama lembaga',100),instructions=text(b.paymentInstructions||'','Petunjuk pembayaran',2000,false),support=safeUrl(b.supportUrl||'https://abdiajar.framer.ai/');
  await run(db,"INSERT OR IGNORE INTO settings(id) VALUES('org')");return guarded(db,m,"UPDATE settings SET name=?,payment_instructions=?,support_url=?,revision=revision+1 WHERE id='org' AND revision=?",[name,instructions,support,revision(b)],'settings.update','org','Pengaturan lembaga diperbarui.');
 }
 if(resource==='payments'&&method==='POST')return paymentAction({db,m,env,url,invoiceId:entity,action:sub});
 fail(404,'Fitur atau rute tidak ditemukan.');
}
async function paymentAction(){fail(410,'Pembayaran dikelola manual oleh admin. Tidak ada transaksi online dari aplikasi.','manual_payments_only');}
