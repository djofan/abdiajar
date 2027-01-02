import {fail,text,integer,choice,validDate,today,wibTimestamp,scheduleInput} from './domain.mjs';
import {DEFAULT_PACKAGE_SIZES,validatePackageSizes,readPackageSizes,classPackageSizes,resolvePackageTotal} from './package-options.mjs';

const statement=(db,sql,args=[])=>db.prepare(sql).bind(...args);
const one=(db,sql,args=[])=>statement(db,sql,args).first();
const all=async(db,sql,args=[])=>(await statement(db,sql,args).all()).results;
const stamp=()=>new Date().toISOString();
const uuid=()=>crypto.randomUUID();
const revision=b=>integer(b.revision,'Versi data',0,2147483647);
const key=b=>{if(b.id!==undefined&&!/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(b.id))fail(400,'Identitas permintaan tidak valid.');return b.id||uuid();};
const admin=m=>{if(m.role!=='admin')fail(403,'Tindakan ini hanya tersedia untuk admin.','forbidden');};
const staff=m=>{if(!['admin','teacher'].includes(m.role))fail(403,'Tindakan ini hanya tersedia untuk pengajar dan admin.','forbidden');};
const audit=(db,m,action,id,description)=>statement(db,'INSERT INTO audit_log(id,member_id,action,entity_id,description,created_at) VALUES(?,?,?,?,?,?)',[uuid(),m.id,action,id,description,stamp()]);
async function guarded(db,m,sql,args,action,id,description){
 const results=await db.batch([statement(db,sql,args),statement(db,'INSERT INTO audit_log(id,member_id,action,entity_id,description,created_at) SELECT ?,?,?,?,?,? WHERE changes()>0',[uuid(),m.id,action,id,description,stamp()])]);
 if(!results[0].meta?.changes)fail(409,'Data sudah berubah. Muat ulang lalu coba lagi.','conflict');
 return {ok:true,id};
}
export async function courseCatalog(db){
 const rows=await all(db,'SELECT * FROM courses ORDER BY created_at,name');
 return rows.map(c=>({...c,topics:JSON.parse(c.topics),package_sizes:readPackageSizes(c.package_sizes)}));
}
export function periodInput(params){
 const now=today(),month=new Date(now+'T12:00:00Z');month.setUTCDate(1);month.setUTCMonth(month.getUTCMonth()-1);
 const from=validDate(params.get('from')||month.toISOString().slice(0,10)),to=validDate(params.get('to')||now);
 if(from>to)fail(400,'Tanggal awal harus sebelum atau sama dengan tanggal akhir.');
 if(Date.parse(to)-Date.parse(from)>366*86400000)fail(400,'Pilih periode paling lama satu tahun.');
 return {from,to};
}
async function teacher(db,id){if(!await one(db,"SELECT id FROM members WHERE id=? AND active=1 AND role IN ('teacher','admin')",[id]))fail(400,'Pilih pengajar aktif.');return id;}
async function classAccess(db,m,id){
 staff(m);const row=await one(db,'SELECT c.*,p.name AS course_name,p.package_sizes AS course_package_sizes FROM tutoring_classes c JOIN courses p ON p.id=c.course_id WHERE c.id=?',[id]);
 if(!row)fail(404,'Kelas tidak ditemukan.');if(m.role==='teacher'&&row.teacher_id!==m.id)fail(403,'Kelas ini tidak ditugaskan kepada Anda.','forbidden');return row;
}
async function meetingAccess(db,m,id){
 staff(m);const row=await one(db,'SELECT x.*,c.name AS class_name,c.kind,c.course_id,coalesce(x.fee_override,c.fee_rate) AS fee_rate,c.fee_rate AS class_fee_rate,c.status AS class_status,c.teacher_id AS class_teacher_id,actual.name AS teacher_name,planned.name AS scheduled_teacher_name FROM class_meetings x JOIN tutoring_classes c ON c.id=x.class_id LEFT JOIN members actual ON actual.id=x.teacher_id LEFT JOIN members planned ON planned.id=coalesce(x.scheduled_teacher_id,c.teacher_id) WHERE x.id=?',[id]);
 if(!row)fail(404,'Pertemuan tidak ditemukan.');if(m.role==='teacher'&&row.teacher_id!==m.id)fail(403,'Pertemuan ini tidak ditugaskan kepada Anda.','forbidden');return row;
}
const packageSelect=`SELECT e.*,s.name AS student_name,s.grade,s.active AS student_active,c.name AS class_name,c.kind,c.fee_rate,c.package_sizes AS class_package_sizes,p.package_sizes AS course_package_sizes,p.name AS course_name,m.name AS teacher_name,
 (SELECT count(*) FROM sessions x WHERE x.enrollment_id=e.id AND x.status='done') AS completed,
 (SELECT count(*) FROM sessions x WHERE x.enrollment_id=e.id AND (x.status='done' OR (x.status='scheduled' AND x.closed_at IS NULL))) AS reserved,
 (SELECT coalesce(sum(i.amount),0) FROM invoices i WHERE i.enrollment_id=e.id AND i.status IN ('unpaid','pending')) AS outstanding
 FROM enrollments e JOIN students s ON s.id=e.student_id JOIN tutoring_classes c ON c.id=e.class_id JOIN courses p ON p.id=e.program_id LEFT JOIN members m ON m.id=e.teacher_id`;
const meetingSelect=`SELECT x.*,c.name AS class_name,c.kind,c.teacher_id AS class_teacher_id,p.name AS course_name,m.name AS teacher_name,planned.name AS scheduled_teacher_name,
 (SELECT count(*) FROM sessions s WHERE s.class_meeting_id=x.id AND s.status<>'cancelled') AS participants,
 (SELECT count(*) FROM sessions s WHERE s.class_meeting_id=x.id AND s.status<>'cancelled' AND s.attendance IN ('present','late')) AS present_count,
 (SELECT count(*) FROM sessions s WHERE s.class_meeting_id=x.id AND s.status<>'cancelled' AND s.attendance IN ('excused','sick','absent')) AS absent_count,
 (SELECT count(*) FROM sessions s WHERE s.class_meeting_id=x.id AND s.status<>'cancelled' AND s.attendance='unrecorded') AS unrecorded_count,
 (SELECT count(*) FROM sessions s WHERE s.class_meeting_id=x.id AND s.status='done' AND s.report_at IS NOT NULL) AS report_count,
 a.id AS attendance_id,a.status AS teaching_status,a.fee_rate AS teaching_fee,a.revision AS attendance_revision
 FROM class_meetings x JOIN tutoring_classes c ON c.id=x.class_id JOIN courses p ON p.id=c.course_id LEFT JOIN members m ON m.id=x.teacher_id LEFT JOIN members planned ON planned.id=coalesce(x.scheduled_teacher_id,c.teacher_id) LEFT JOIN teaching_attendance a ON a.meeting_id=x.id`;

export async function schoolData(db,m,params=new URLSearchParams()){
 if(m.role==='student')return null;
 staff(m);const period=periodInput(params),scope=m.role==='teacher',teacherWhere=scope?' AND c.teacher_id=?':'',teacherArgs=scope?[m.id]:[];
 const [classes,packages,meetings,attendance,batches,summary,invoices]=await Promise.all([
  all(db,`SELECT c.*,(SELECT count(*) FROM class_meetings x WHERE x.class_id=c.id) AS scheduled_meetings,(SELECT count(*) FROM class_meetings x WHERE x.class_id=c.id AND x.status='done') AS completed_meetings,p.name AS course_name,m.name AS teacher_name FROM tutoring_classes c JOIN courses p ON p.id=c.course_id LEFT JOIN members m ON m.id=c.teacher_id WHERE 1=1${scope?' AND c.teacher_id=?':''} ORDER BY c.status,c.name LIMIT 500`,teacherArgs),
  all(db,`${packageSelect} WHERE 1=1${teacherWhere} ORDER BY s.active DESC,s.name,e.cycle DESC LIMIT 2500`,teacherArgs),
  all(db,`${meetingSelect} WHERE x.date BETWEEN ? AND ?${scope?' AND x.teacher_id=?':''} ORDER BY x.date DESC,x.time DESC LIMIT 1000`,[period.from,period.to,...teacherArgs]),
  all(db,`SELECT a.*,x.date,x.time,x.scheduled_teacher_id,c.name AS class_name,c.kind,m.name AS teacher_name,planned.name AS scheduled_teacher_name,
   (SELECT b.status FROM payroll_items i JOIN payroll_batches b ON b.id=i.batch_id WHERE i.attendance_id=a.id AND i.voided=0) AS payroll_status,
   (SELECT i.batch_id FROM payroll_items i WHERE i.attendance_id=a.id AND i.voided=0) AS batch_id
   FROM teaching_attendance a JOIN class_meetings x ON x.id=a.meeting_id JOIN tutoring_classes c ON c.id=x.class_id JOIN members m ON m.id=a.teacher_id LEFT JOIN members planned ON planned.id=x.scheduled_teacher_id WHERE x.date BETWEEN ? AND ?${scope?' AND a.teacher_id=?':''} ORDER BY x.date DESC,x.time DESC LIMIT 1000`,[period.from,period.to,...teacherArgs]),
  all(db,`SELECT b.*,m.name AS teacher_name,(SELECT count(*) FROM payroll_items i WHERE i.batch_id=b.id) AS meetings FROM payroll_batches b JOIN members m ON m.id=b.teacher_id WHERE b.period_start<=? AND b.period_end>=?${scope?' AND b.teacher_id=?':''} ORDER BY b.created_at DESC LIMIT 300`,[period.to,period.from,...teacherArgs]),
  scope?one(db,"SELECT count(DISTINCT e.student_id) AS active_students FROM enrollments e JOIN students s ON s.id=e.student_id WHERE e.teacher_id=? AND e.status='active' AND e.closed_at IS NULL AND s.active=1",[m.id]):one(db,"SELECT count(*) AS active_students FROM students WHERE active=1"),
  m.role==='admin'?all(db,'SELECT i.*,e.student_id,e.program_id,st.name AS student_name,st.active AS student_active,c.name AS class_name,p.name AS course_name,(SELECT coalesce(sum(paid.amount),0) FROM invoice_payments paid WHERE paid.invoice_id=i.id) AS recorded_amount FROM invoices i JOIN enrollments e ON e.id=i.enrollment_id JOIN students st ON st.id=e.student_id JOIN tutoring_classes c ON c.id=e.class_id JOIN courses p ON p.id=e.program_id ORDER BY i.created_at DESC LIMIT 2000'):[],
 ]);
 const upcoming=await all(db,`${meetingSelect} WHERE c.status='active' AND p.active=1 AND x.status='scheduled' AND x.date>=?${scope?' AND x.teacher_id=?':''} ORDER BY x.date,x.time LIMIT 12`,[today(),...teacherArgs]);
 const financial=m.role==='admin'?await one(db,"SELECT coalesce(sum(CASE WHEN status IN ('unpaid','pending') THEN amount-coalesce((SELECT sum(p.amount) FROM invoice_payments p WHERE p.invoice_id=invoices.id),0) ELSE 0 END),0) AS outstanding,count(CASE WHEN status='pending' THEN 1 END) AS pending_invoices FROM invoices"):{outstanding:null,pending_invoices:null};
 const feeSummary=await one(db,`SELECT count(CASE WHEN a.status='pending' THEN 1 END) AS pending_attendance,coalesce(sum(CASE WHEN a.status='approved' AND NOT EXISTS(SELECT 1 FROM payroll_items i WHERE i.attendance_id=a.id AND i.voided=0) THEN a.fee_rate ELSE 0 END),0) AS eligible_fee FROM teaching_attendance a WHERE 1=1${scope?' AND a.teacher_id=?':''}`,teacherArgs);
 const invoiceIds=invoices.map(i=>i.id),paymentHistory=invoiceIds.length?await all(db,`SELECT id,invoice_id,amount,paid_on,method,reference,created_at FROM invoice_payments WHERE invoice_id IN (${invoiceIds.map(()=>'?').join(',')}) ORDER BY created_at`,invoiceIds):[];
 return {period,classes:classes.map(c=>({...c,package_sizes:c.package_sizes===null?null:readPackageSizes(c.package_sizes)})),packages,invoices:invoices.map(i=>({...i,paid_amount:i.status==='paid'&&!i.recorded_amount?i.amount:i.recorded_amount,payment_history:paymentHistory.filter(p=>p.invoice_id===i.id)})),meetings,attendance,batches,upcoming,summary:{...summary,...financial,...feeSummary,active_classes:classes.filter(c=>c.status==='active').length},lowPackages:packages.filter(e=>e.student_active&&e.status==='active'&&!e.closed_at&&e.total-e.completed<=2)};
}

async function attachFuture(db,enrollment,extra=[]){
 const available=enrollment.total;
 const rows=await all(db,"SELECT * FROM class_meetings WHERE class_id=? AND status='scheduled' AND (date>? OR (date=? AND time>?)) ORDER BY date,time LIMIT ?",[enrollment.class_id,today(),today(),new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Jakarta',hour:'2-digit',minute:'2-digit'}).format(new Date()),available]);
 return [...extra,...rows.map(x=>statement(db,'INSERT INTO sessions(id,enrollment_id,class_meeting_id,date,time,duration,mode,meeting,location,note,created_by,created_at) SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM enrollments WHERE id=?)',[uuid(),enrollment.id,x.id,x.date,x.time,x.duration,x.mode,x.meeting,x.location,x.note,x.created_by,stamp(),enrollment.id]))];
}

async function createMeeting(db,m,c,b){
 if(c.meeting_total!=null)fail(409,'Jumlah pertemuan kelas sudah ditetapkan. Gunakan daftar pertemuan untuk menjadwalkan ulang.');
 if(c.status!=='active'||!c.teacher_id)fail(409,'Aktifkan kelas dan tentukan pengajar terlebih dahulu.');
 const id=key(b),existing=await one(db,'SELECT id,class_id FROM class_meetings WHERE id=?',[id]);if(existing){if(existing.class_id!==c.id)fail(409,'Identitas pertemuan sudah digunakan.');return {ok:true,id};}
 const s=scheduleInput(b),roster=await all(db,`${packageSelect} WHERE e.class_id=? AND e.status='active' AND e.closed_at IS NULL AND s.active=1 ORDER BY s.name`,[c.id]);
 const eligible=roster.filter(e=>e.reserved<e.total);if(!eligible.length)fail(409,'Tidak ada paket aktif dengan slot tersedia. Tambahkan siswa atau perpanjang paket terlebih dahulu.');
 const commands=[statement(db,'INSERT INTO class_meetings(id,class_id,teacher_id,date,time,duration,mode,meeting,location,note,created_by,created_at) SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM tutoring_classes WHERE id=? AND (? IS NULL OR plan_token=?))',[id,c.id,c.teacher_id,s.date,s.time,s.duration,s.mode,s.meeting,s.location,s.note,m.id,stamp(),c.id,null,null])];
 for(const e of eligible)commands.push(statement(db,'INSERT INTO sessions(id,enrollment_id,class_meeting_id,date,time,duration,mode,meeting,location,note,created_by,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',[uuid(),e.id,id,s.date,s.time,s.duration,s.mode,s.meeting,s.location,s.note,m.id,stamp()]));
 commands.push(audit(db,m,'meeting.create',id,`Pertemuan ${c.name} dibuat untuk ${eligible.length} siswa.`));await db.batch(commands);return {ok:true,id};
}

function planCommands(db,m,c,schedules,roster,token=null){
 const commands=[];
 for(const s of schedules){const id=uuid();commands.push(statement(db,'INSERT INTO class_meetings(id,class_id,teacher_id,date,time,duration,mode,meeting,location,note,created_by,created_at) SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM tutoring_classes WHERE id=? AND (? IS NULL OR plan_token=?))',[id,c.id,c.teacher_id,s.date,s.time,s.duration,s.mode,s.meeting,s.location,s.note,m.id,stamp(),c.id,token,token]));
 for(const e of roster)commands.push(statement(db,'INSERT INTO sessions(id,enrollment_id,class_meeting_id,date,time,duration,mode,meeting,location,note,created_by,created_at) SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM class_meetings WHERE id=?)',[uuid(),e.id,id,s.date,s.time,s.duration,s.mode,s.meeting,s.location,s.note,m.id,stamp(),id]));}
 return commands;
}
function plannedSchedules(value,total){
 if(!Array.isArray(value)||value.length!==total)fail(400,'Isi seluruh jadwal sesuai jumlah pertemuan kelas.');return value.map(x=>scheduleInput(x));
}
async function readyToClose(db,x){
 if(x.status==='cancelled')fail(409,'Pertemuan dibatalkan.');
 if(wibTimestamp(x.date,x.time)+x.duration*60000>Date.now())fail(409,'Pertemuan baru dapat ditutup setelah waktu mengajarnya berakhir.');
 const rows=await all(db,"SELECT * FROM sessions WHERE class_meeting_id=? AND status<>'cancelled'",[x.id]);
 if(!rows.length)fail(409,'Pertemuan ini tidak memiliki peserta.');
 if(rows.some(s=>s.attendance==='unrecorded'))fail(409,'Catat absensi seluruh siswa sebelum menutup pertemuan.');
 return rows;
}

async function mutateMeeting(db,m,x,b){
 const rev=revision(b),nonce=uuid();
 if(b.action==='assign-teacher'){
  admin(m);if(x.status==='cancelled')fail(409,'Pertemuan dibatalkan.');
  if(await one(db,'SELECT id FROM teaching_attendance WHERE meeting_id=?',[x.id]))fail(409,'Absensi mengajar sudah diajukan. Pengajar dan fee pertemuan terkunci.');
  const teacherId=await teacher(db,b.teacherId),fee=integer(b.feeRate??x.fee_rate,'Fee pengajar pertemuan',0,10000000),reason=text(b.reason,'Alasan penggantian',1500),target=await one(db,'SELECT name FROM members WHERE id=?',[teacherId]);
  const results=await db.batch([
   statement(db,"UPDATE class_meetings SET teacher_id=?,fee_override=?,substitution_note=?,assigned_by=?,assigned_at=?,mutation_id=?,revision=revision+1 WHERE id=? AND revision=? AND status<>'cancelled' AND NOT EXISTS(SELECT 1 FROM teaching_attendance WHERE meeting_id=?)",[teacherId,fee,reason,m.id,stamp(),nonce,x.id,rev,x.id]),
   statement(db,'UPDATE sessions SET revision=revision+1 WHERE class_meeting_id=? AND EXISTS(SELECT 1 FROM class_meetings WHERE id=? AND mutation_id=?)',[x.id,x.id,nonce]),
  ]);if(!results[0].meta?.changes)fail(409,'Pertemuan sudah berubah. Muat ulang.','conflict');
  await audit(db,m,'meeting.assign-teacher',x.id,'Pengajar pertemuan '+(x.teacher_name||'belum ditentukan')+' menjadi '+target.name+'. Fee '+fee+'. Alasan: '+reason).run();return {ok:true,id:x.id};
 }
 if(m.role==='teacher'&&x.teacher_id!==m.id)fail(403,'Perubahan pertemuan dilakukan oleh pengajar yang bertugas.','forbidden');
 if(b.action==='finish'){
  if(m.role!=='teacher'||x.teacher_id!==m.id)fail(403,'Pertemuan hanya dapat diselesaikan oleh pengajar yang ditugaskan.','forbidden');
  await readyToClose(db,x);
  const results=await db.batch([
   statement(db,"UPDATE class_meetings SET status='done',closed_at=?,mutation_id=?,revision=revision+1 WHERE id=? AND revision=? AND status<>'cancelled'",[stamp(),nonce,x.id,rev]),
   statement(db,"UPDATE sessions SET status=CASE WHEN attendance IN ('present','late') THEN 'done' ELSE status END,completed_at=CASE WHEN attendance IN ('present','late') THEN coalesce(completed_at,?) ELSE completed_at END,closed_at=coalesce(closed_at,?),revision=revision+1 WHERE class_meeting_id=? AND status<>'cancelled' AND closed_at IS NULL AND EXISTS(SELECT 1 FROM class_meetings WHERE id=? AND mutation_id=?)",[stamp(),stamp(),x.id,x.id,nonce]),
  ]);if(!results[0].meta?.changes)fail(409,'Pertemuan sudah berubah. Muat ulang.','conflict');await audit(db,m,'meeting.finish',x.id,'Pertemuan ditutup; hanya kehadiran yang selesai memakai sesi paket.').run();return {ok:true,id:x.id};
 }
 if(await one(db,'SELECT id FROM teaching_attendance WHERE meeting_id=?',[x.id]))fail(409,'Absensi mengajar sudah diajukan. Jadwal dan pertemuan terkunci.');
 const attendance=await one(db,"SELECT count(*) AS n FROM sessions WHERE class_meeting_id=? AND (attendance<>'unrecorded' OR status='done' OR closed_at IS NOT NULL)",[x.id]);
 if(attendance.n||x.status==='done')fail(409,'Absensi sudah tercatat. Buat pertemuan pengganti agar riwayat tetap sesuai.');
 if(b.action==='cancel'){
  const results=await db.batch([
   statement(db,"UPDATE class_meetings SET status='cancelled',revision=revision+1,mutation_id=? WHERE id=? AND revision=? AND status='scheduled'",[nonce,x.id,rev]),
   statement(db,"UPDATE sessions SET status='cancelled',revision=revision+1 WHERE class_meeting_id=? AND EXISTS(SELECT 1 FROM class_meetings WHERE id=? AND mutation_id=?)",[x.id,x.id,nonce]),
  ]);if(!results[0].meta?.changes)fail(409,'Pertemuan sudah berubah. Muat ulang.','conflict');await audit(db,m,'meeting.cancel',x.id,'Pertemuan kelas dibatalkan untuk seluruh peserta.').run();return {ok:true,id:x.id};
 }
 if(b.action==='edit'){
  if(x.status!=='scheduled')fail(409,'Hanya pertemuan terjadwal yang dapat diubah.');const s=scheduleInput(b);
  const results=await db.batch([
   statement(db,"UPDATE class_meetings SET date=?,time=?,duration=?,mode=?,meeting=?,location=?,note=?,mutation_id=?,revision=revision+1 WHERE id=? AND revision=? AND status='scheduled'",[s.date,s.time,s.duration,s.mode,s.meeting,s.location,s.note,nonce,x.id,rev]),
   statement(db,'UPDATE sessions SET date=?,time=?,duration=?,mode=?,meeting=?,location=?,note=?,revision=revision+1 WHERE class_meeting_id=? AND EXISTS(SELECT 1 FROM class_meetings WHERE id=? AND mutation_id=?)',[s.date,s.time,s.duration,s.mode,s.meeting,s.location,s.note,x.id,x.id,nonce]),
  ]);if(!results[0].meta?.changes)fail(409,'Pertemuan sudah berubah. Muat ulang.','conflict');await audit(db,m,'meeting.update',x.id,'Jadwal kelas dan seluruh peserta diperbarui.').run();return {ok:true,id:x.id};
 }
 fail(400,'Tindakan pertemuan tidak dikenal.');
}

async function claimTeaching(db,m,x,b){
 if(m.role!=='teacher'||x.teacher_id!==m.id)fail(403,'Absensi mengajar harus diisi sendiri oleh pengajar yang ditugaskan.','forbidden');
 if(b.confirmed!==true)fail(400,'Konfirmasikan bahwa Anda telah selesai mengajar.');
 if(x.fee_rate<=0)fail(409,'Tarif fee kelas belum diatur. Minta admin mengisinya terlebih dahulu.');
 const rows=await readyToClose(db,x),note=text(b.note||'','Catatan mengajar',1500,!rows.some(s=>['present','late'].includes(s.attendance))),existing=await one(db,'SELECT * FROM teaching_attendance WHERE meeting_id=?',[x.id]);
 if(existing&&existing.status!=='rejected')fail(409,'Absensi mengajar sudah tercatat satu kali untuk pertemuan ini.');
 if(existing&&existing.revision!==revision(b))fail(409,'Absensi sudah berubah. Muat ulang.','conflict');
 const nonce=uuid(),id=existing?.id||key(b),commands=[statement(db,"UPDATE class_meetings SET status='done',closed_at=coalesce(closed_at,?),mutation_id=?,revision=revision+1 WHERE id=? AND revision=? AND status<>'cancelled'",[stamp(),nonce,x.id,integer(b.meetingRevision,'Versi pertemuan',0,2147483647)])];
 commands.push(statement(db,"UPDATE sessions SET status=CASE WHEN attendance IN ('present','late') THEN 'done' ELSE status END,completed_at=CASE WHEN attendance IN ('present','late') THEN coalesce(completed_at,?) ELSE completed_at END,closed_at=coalesce(closed_at,?),revision=revision+1 WHERE class_meeting_id=? AND status<>'cancelled' AND closed_at IS NULL AND EXISTS(SELECT 1 FROM class_meetings WHERE id=? AND mutation_id=?)",[stamp(),stamp(),x.id,x.id,nonce]));
 if(existing)commands.push(statement(db,"UPDATE teaching_attendance SET status='pending',fee_rate=?,note=?,review_note='',reviewed_at=NULL,reviewed_by=NULL,submitted_at=?,revision=revision+1 WHERE id=? AND status='rejected' AND revision=? AND EXISTS(SELECT 1 FROM class_meetings WHERE id=? AND mutation_id=?)",[x.fee_rate,note,stamp(),id,existing.revision,x.id,nonce]));
 else commands.push(statement(db,"INSERT INTO teaching_attendance(id,meeting_id,teacher_id,fee_rate,note,submitted_at) SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM class_meetings WHERE id=? AND mutation_id=?)",[id,x.id,m.id,x.fee_rate,note,stamp(),x.id,nonce]));
 const result=await db.batch(commands);if(!result[0].meta?.changes||!result.at(-1).meta?.changes)fail(409,'Pertemuan atau absensi sudah berubah. Muat ulang.','conflict');
 await audit(db,m,'teaching.claim',id,'Pengajar menyatakan selesai mengajar; satu fee per pertemuan menunggu pemeriksaan admin.').run();return {ok:true,id};
}

export async function lessonSummary(db,m,params){
 const period=periodInput(params),studentId=params.get('student'),args=[period.from,period.to];let scope='';
 if(m.role==='student'){scope=' AND st.active=1 AND st.student_email=?';args.push(m.email);if(studentId&&!await one(db,'SELECT id FROM students WHERE id=? AND active=1 AND student_email=?',[studentId,m.email]))fail(403,'Murid tidak tersedia untuk akun ini.','forbidden');}
 else if(m.role==='teacher'){scope=' AND (cm.teacher_id=? OR c.teacher_id=?)';args.push(m.id,m.id);}
 if(studentId){scope+=' AND e.student_id=?';args.push(studentId);}
 const rows=await all(db,`SELECT s.id,s.date,s.time,s.attendance,s.report_topic,s.report_progress,s.report_homework,s.report_next,s.report_score,s.report_at,st.id AS student_id,st.name AS student_name,c.name AS class_name,c.kind,p.name AS course_name,tm.name AS teacher_name FROM sessions s JOIN enrollments e ON e.id=s.enrollment_id JOIN students st ON st.id=e.student_id JOIN tutoring_classes c ON c.id=e.class_id JOIN courses p ON p.id=e.program_id JOIN class_meetings cm ON cm.id=s.class_meeting_id LEFT JOIN members tm ON tm.id=cm.teacher_id WHERE s.status='done' AND s.report_at IS NOT NULL AND s.date BETWEEN ? AND ?${scope} ORDER BY st.name,s.date,s.time LIMIT 2000`,args);
 const scores=rows.filter(s=>s.report_score!==null).map(s=>s.report_score);
 return {period,rows,summary:{meetings:rows.length,students:new Set(rows.map(s=>s.student_id)).size,average:scores.length?Math.round(scores.reduce((a,b)=>a+b,0)/scores.length):null}};
}

export async function schoolRoute({db,m,url,method,parts,b}){
 const [resource,id,sub]=parts;
 if(resource==='lesson-summary'&&method==='GET')return lessonSummary(db,m,url.searchParams);
 if(resource==='attendance-meetings'&&method==='GET'){
  if(m.role!=='teacher')fail(403,'Hanya pengajar yang dapat melihat daftar absensi ini.','forbidden');
  const meetings=await all(db,`${meetingSelect} WHERE x.teacher_id=? ORDER BY x.date DESC,x.time DESC,x.id LIMIT 3000`,[m.id]);
  return {meetings};
 }
 if(!['school','courses','classes','meetings','teaching-attendance','payroll','packages'].includes(resource))return null;
 staff(m);
 if(resource==='school'&&method==='GET')return schoolData(db,m,url.searchParams);
 if(resource==='courses'){
  admin(m);if(!['POST','PATCH'].includes(method))fail(405,'Metode tidak didukung.');
  const name=text(b.name,'Nama kursus',100),description=text(b.description||'','Deskripsi',2000,false),topics=Array.isArray(b.topics)?b.topics.map(x=>text(x,'Topik',150)).slice(0,20):[];
  if(method==='POST'){const courseId=key(b),sizes=validatePackageSizes(b.packageSizes??[...DEFAULT_PACKAGE_SIZES]);await db.batch([statement(db,'INSERT INTO courses(id,name,sub,description,icon,color,topics,package_sizes,created_at) VALUES(?,?,?,?,?,?,?,?,?)',[courseId,name,text(b.sub||'','Keterangan',100,false),description,'book','',JSON.stringify(topics),JSON.stringify(sizes),stamp()]),audit(db,m,'course.create',courseId,'Kursus dan pilihan paket ditambahkan.')]);return {ok:true,id:courseId};}
  const existing=await one(db,'SELECT package_sizes FROM courses WHERE id=?',[id]);if(!existing)fail(404,'Kursus tidak ditemukan.');
  const sizes=validatePackageSizes(b.packageSizes===undefined?readPackageSizes(existing.package_sizes):b.packageSizes);
  const active=b.active===false?0:1;if(!active&&await one(db,"SELECT id FROM tutoring_classes WHERE course_id=? AND status='active' LIMIT 1",[id]))fail(409,'Jeda seluruh kelas sebelum mengarsipkan kursus.');
  return guarded(db,m,'UPDATE courses SET name=?,sub=?,description=?,topics=?,active=?,package_sizes=?,revision=revision+1 WHERE id=? AND revision=?',[name,text(b.sub||'','Keterangan',100,false),description,JSON.stringify(topics),active,JSON.stringify(sizes),id,revision(b)],'course.update',id,'Kursus dan pilihan paket diperbarui; paket siswa yang sudah aktif tetap.');
 }
 if(resource==='classes'){
  if(method==='POST'&&!id){
   admin(m);const classId=key(b),courseId=text(b.courseId,'Kursus',100);if(!await one(db,'SELECT id FROM courses WHERE id=? AND active=1',[courseId]))fail(400,'Pilih kursus aktif.');
   const kind=choice(b.kind,['private','group'],'Jenis kelas');
   const total=integer(b.meetingTotal,'Jumlah pertemuan kelas',1,200),schedules=b.meetings===undefined||Array.isArray(b.meetings)&&b.meetings.length===0?[]:plannedSchedules(b.meetings,total),teacherId=await teacher(db,b.teacherId);
   const pupils=b.studentIds;if(!Array.isArray(pupils)||pupils.length<(kind==='group'?2:1)||pupils.length>(kind==='group'?50:1)||new Set(pupils).size!==pupils.length)fail(400,kind==='private'?'Kelas privat harus memiliki tepat satu siswa.':'Kelas grup harus memiliki 2–50 siswa.');
   const capacity=kind==='private'?1:pupils.length;
   for(const pupil of pupils)if(!await one(db,'SELECT id FROM students WHERE id=? AND active=1',[pupil]))fail(400,'Pilih siswa aktif.');
   const roster=pupils.map(studentId=>({id:uuid(),studentId})),commands=[statement(db,'INSERT INTO tutoring_classes(id,course_id,teacher_id,name,kind,capacity,fee_rate,package_sizes,meeting_total,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)',[classId,courseId,teacherId,text(b.name,'Nama kelas',120),kind,capacity,integer(b.feeRate,'Fee pengajar per pertemuan',0,10000000),JSON.stringify([total]),total,stamp()])];
   for(const e of roster)commands.push(statement(db,"INSERT INTO enrollments(id,student_id,program_id,class_id,teacher_id,total,rate,status,cycle,created_at) VALUES(?,?,?,?,?,?,0,'active',1,?)",[e.id,e.studentId,courseId,classId,teacherId,total,stamp()]));
   commands.push(...planCommands(db,m,{id:classId,teacher_id:teacherId},schedules,roster),audit(db,m,'class.create',classId,'Kelas, siswa, dan seluruh jadwal pertemuan dibuat.'));await db.batch(commands);return {ok:true,id:classId};
  }
  const c=await classAccess(db,m,id);
  if(method==='POST'&&sub==='assign-future'){
   admin(m);if(c.revision!==revision(b))fail(409,'Kelas sudah berubah. Muat ulang daftar pertemuan.','conflict');
   const teacherId=await teacher(db,b.teacherId),fee=integer(b.feeRate,'Fee pengajar pertemuan',0,10000000),reason=text(b.reason,'Alasan penggantian',1500);
   const time=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Jakarta',hour:'2-digit',minute:'2-digit'}).format(new Date()),now=today();
   const rows=await all(db,"SELECT x.id,x.revision,x.teacher_id,(SELECT count(*) FROM teaching_attendance WHERE meeting_id=x.id) AS claimed,(SELECT count(*) FROM sessions WHERE class_meeting_id=x.id AND (attendance<>'unrecorded' OR status<>'scheduled' OR closed_at IS NOT NULL)) AS recorded FROM class_meetings x WHERE x.class_id=? AND x.status='scheduled' AND (x.date>? OR (x.date=? AND x.time>?)) ORDER BY x.date,x.time",[id,now,now,time]);
   if(!rows.length)fail(409,'Tidak ada sesi mendatang yang dapat diubah.');
   if(rows.some(x=>x.claimed||x.recorded))fail(409,'Ada sesi mendatang yang sudah memiliki absensi. Ubah hanya sesi yang belum dicatat melalui pengaturan pertemuan.');
   const nonce=uuid(),nextRevision=c.revision+1,commands=[statement(db,'UPDATE tutoring_classes SET revision=revision+1 WHERE id=? AND revision=?',[id,c.revision])];
   for(const row of rows)commands.push(statement(db,"UPDATE class_meetings SET teacher_id=?,fee_override=?,substitution_note=?,assigned_by=?,assigned_at=?,mutation_id=?,revision=revision+1 WHERE id=? AND revision=? AND status='scheduled' AND NOT EXISTS(SELECT 1 FROM teaching_attendance WHERE meeting_id=?) AND EXISTS(SELECT 1 FROM tutoring_classes WHERE id=? AND revision=?)",[teacherId,fee,reason,m.id,stamp(),nonce,row.id,row.revision,row.id,id,nextRevision]));
   commands.push(statement(db,'UPDATE sessions SET revision=revision+1 WHERE class_meeting_id IN (SELECT id FROM class_meetings WHERE class_id=? AND mutation_id=?)',[id,nonce]));
   const results=await db.batch(commands);if(!results[0].meta?.changes||results.slice(1,1+rows.length).some(x=>!x.meta?.changes))fail(409,'Jadwal berubah saat disimpan. Muat ulang dan periksa pengajar tiap sesi.','conflict');
   await audit(db,m,'class.assign-future',id,`${rows.length} sesi mendatang ditugaskan kepada pengajar ${teacherId}. Fee ${fee}. Alasan: ${reason}`).run();
   return {ok:true,id,updated:rows.length};
  }
  if(method==='POST'&&sub==='roster'){
   admin(m);const enrollmentId=text(b.enrollmentId,'Peserta kelas',100),action=choice(b.action,['move','remove'],'Tindakan peserta');
   const e=await one(db,`${packageSelect} WHERE e.id=? AND e.class_id=? AND e.status='active' AND e.closed_at IS NULL`,[enrollmentId,id]);
   if(!e)fail(404,'Peserta aktif tidak ditemukan dalam kelas ini. Muat ulang daftar kelas.');
   if(e.revision!==revision(b))fail(409,'Data siswa sudah berubah. Muat ulang lalu coba lagi.','conflict');
   const history=await one(db,"SELECT (SELECT count(*) FROM sessions WHERE enrollment_id=? AND status<>'scheduled') AS past,(SELECT count(*) FROM invoices WHERE enrollment_id=?) AS bills",[e.id,e.id]);
   if(history.past||history.bills)fail(409,'Peserta memiliki riwayat pertemuan atau tagihan. Data tersebut tidak dapat dipindah atau dikeluarkan lewat aksi cepat.');
   const currentCount=await one(db,"SELECT count(*) AS n FROM enrollments WHERE class_id=? AND status='active' AND closed_at IS NULL",[id]);
   if(c.kind==='group'&&currentCount.n<=2)fail(409,'Kelas grup harus memiliki sedikitnya dua siswa. Tambahkan siswa lain terlebih dahulu.');
   let target=null;
   if(action==='move'){
    target=await classAccess(db,m,text(b.targetClassId,'Kelas tujuan',100));
    if(target.id===id||target.status!=='active'||target.course_id!==c.course_id)fail(400,'Pilih kelas aktif lain dari kursus yang sama.');
    if(await one(db,"SELECT id FROM class_meetings WHERE class_id=? AND status='done' LIMIT 1",[target.id]))fail(409,'Kelas tujuan sudah memiliki pertemuan selesai. Pilih kelas yang belum dimulai.');
    const targetCount=await one(db,"SELECT count(*) AS n FROM enrollments WHERE class_id=? AND status='active' AND closed_at IS NULL",[target.id]);
    if(targetCount.n>=(target.kind==='private'?1:50))fail(409,'Kelas tujuan sudah penuh.');
    if(await one(db,"SELECT id FROM enrollments WHERE student_id=? AND class_id=? AND status='active' AND closed_at IS NULL",[e.student_id,target.id]))fail(409,'Siswa sudah terdaftar di kelas tujuan.');
   }
   const nextRevision=e.revision+1,commands=[];
   if(target?.kind==='group')commands.push(statement(db,"UPDATE tutoring_classes SET capacity=capacity+1 WHERE id=? AND capacity<50 AND capacity<=(SELECT count(*) FROM enrollments WHERE class_id=? AND status='active' AND closed_at IS NULL)",[target.id,target.id]));
   const changedIndex=commands.length;
   commands.push(action==='move'?statement(db,'UPDATE enrollments SET class_id=?,teacher_id=?,total=?,revision=revision+1 WHERE id=? AND class_id=? AND revision=? AND status=\'active\' AND closed_at IS NULL',[target.id,target.teacher_id,target.meeting_total||e.total,e.id,id,e.revision]):statement(db,"UPDATE enrollments SET status='paused',closed_at=?,revision=revision+1 WHERE id=? AND class_id=? AND revision=? AND status='active' AND closed_at IS NULL",[stamp(),e.id,id,e.revision]));
   commands.push(statement(db,'DELETE FROM sessions WHERE enrollment_id=? AND status=\'scheduled\' AND EXISTS(SELECT 1 FROM enrollments WHERE id=? AND revision=?)',[e.id,e.id,nextRevision]));
   if(target){
    const future=await all(db,"SELECT * FROM class_meetings WHERE class_id=? AND status='scheduled' AND (date>? OR (date=? AND time>?)) ORDER BY date,time LIMIT ?",[target.id,today(),today(),new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Jakarta',hour:'2-digit',minute:'2-digit'}).format(new Date()),target.meeting_total||e.total]);
    for(const meeting of future)commands.push(statement(db,'INSERT INTO sessions(id,enrollment_id,class_meeting_id,date,time,duration,mode,meeting,location,note,created_by,created_at) SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM enrollments WHERE id=? AND class_id=? AND revision=?)',[uuid(),e.id,meeting.id,meeting.date,meeting.time,meeting.duration,meeting.mode,meeting.meeting,meeting.location,meeting.note,meeting.created_by,stamp(),e.id,target.id,nextRevision]));
   }
   const results=await db.batch(commands);if(!results[changedIndex].meta?.changes)fail(409,'Data siswa sudah berubah. Muat ulang lalu coba lagi.','conflict');
   await audit(db,m,action==='move'?'class.student.move':'class.student.remove',e.id,action==='move'?'Siswa dipindahkan ke kelas lain sebelum pertemuan berlangsung.':'Siswa dikeluarkan dari kelas sebelum pertemuan berlangsung.').run();
   return {ok:true,id:e.id};
  }
  if(method==='GET'&&sub==='meeting-history'){
   const meetings=await all(db,`${meetingSelect} WHERE x.class_id=? ORDER BY x.date DESC,x.time DESC,x.id`,[id]);
   return {classId:id,meetings};
  }
  if(method==='POST'&&sub==='complete-plan'){
   admin(m);const existing=await one(db,'SELECT count(*) AS n FROM class_meetings WHERE class_id=?',[id]);
   const total=integer(c.meeting_total,'Jumlah pertemuan kelas',1,200),missing=total-existing.n;if(missing<=0)fail(409,'Seluruh pertemuan kelas sudah dijadwalkan.');
   if(!Array.isArray(b.meetings)||b.meetings.length<1||b.meetings.length>missing)fail(400,'Isi satu atau beberapa jadwal sesuai sisa pertemuan kelas.');const schedules=b.meetings.map(scheduleInput),roster=await all(db,"SELECT id FROM enrollments WHERE class_id=? AND status='active' AND closed_at IS NULL",[id]);
   const nonce=uuid(),lock=statement(db,'UPDATE tutoring_classes SET revision=revision+1,plan_token=? WHERE id=? AND revision=? AND (SELECT count(*) FROM class_meetings WHERE class_id=?)=?',[nonce,id,revision(b),id,existing.n]);
   // A stale plan must fail before any additional meeting is inserted.
   const commands=[lock,...planCommands(db,m,c,schedules,roster,nonce)];
   if(c.revision!==revision(b))fail(409,'Kelas sudah berubah. Muat ulang.','conflict');const results=await db.batch(commands);if(!results[0].meta?.changes)fail(409,'Jadwal kelas sudah berubah. Muat ulang.','conflict');await audit(db,m,'class.complete-plan',id,'Jadwal kelas dilengkapi.').run();return {ok:true,id};
  }
  if(method==='PATCH'&&!sub){
   admin(m);const teacherId=await teacher(db,b.teacherId),kind=choice(b.kind,['private','group'],'Jenis kelas'),capacity=kind==='private'?1:Math.max(2,c.capacity),status=choice(b.status,['active','paused'],'Status kelas');
   if(status==='active'&&!await one(db,'SELECT id FROM courses WHERE id=? AND active=1',[c.course_id]))fail(409,'Aktifkan kursus sebelum mengaktifkan kelas.');
   const roster=await one(db,"SELECT count(*) AS n FROM enrollments WHERE class_id=? AND status='active' AND closed_at IS NULL",[id]);if(capacity<roster.n)fail(409,'Kapasitas tidak boleh lebih kecil dari peserta aktif.');
   if((teacherId!==c.teacher_id||status==='paused')&&await one(db,"SELECT id FROM class_meetings WHERE class_id=? AND status='scheduled' LIMIT 1",[id]))fail(409,'Selesaikan atau batalkan jadwal sebelum mengganti pengajar atau menjeda kelas.');
   const sizes=b.packageSizes===undefined?c.package_sizes:b.packageSizes===null?null:JSON.stringify(validatePackageSizes(b.packageSizes));
   const results=await db.batch([statement(db,'UPDATE tutoring_classes SET name=?,teacher_id=?,kind=?,capacity=?,fee_rate=?,status=?,package_sizes=?,revision=revision+1 WHERE id=? AND revision=?',[text(b.name,'Nama kelas',120),teacherId,kind,capacity,integer(b.feeRate,'Fee pengajar',0,10000000),status,sizes,id,revision(b)]),statement(db,'UPDATE enrollments SET teacher_id=?,status=?,revision=revision+1 WHERE class_id=? AND closed_at IS NULL AND (teacher_id IS NOT ? OR status<>?) AND EXISTS(SELECT 1 FROM tutoring_classes WHERE id=? AND teacher_id=? AND status=? AND revision=?)',[teacherId,status,id,teacherId,status,id,teacherId,status,revision(b)+1])]);
   if(!results[0].meta?.changes)fail(409,'Kelas sudah berubah. Muat ulang.','conflict');await audit(db,m,'class.update',id,'Kelas dan tarif fee diperbarui; fee yang telah diajukan tetap.').run();return {ok:true,id};
  }
  if(method==='POST'&&sub==='enroll'){
   admin(m);if(c.status!=='active')fail(409,'Kelas sedang dijeda.');const pupil=await one(db,'SELECT * FROM students WHERE id=? AND active=1',[text(b.studentId,'Siswa',100)]);if(!pupil)fail(400,'Pilih siswa aktif.');
   const total=c.meeting_total??resolvePackageTotal(b,classPackageSizes(c));if(c.meeting_total!=null&&b.total!==undefined&&b.total!==total)fail(409,'Jumlah pertemuan siswa harus sama dengan kelas.');const rate=integer(b.rate,'Tarif siswa per sesi',0,10000000),enrollmentId=key(b),cycle=(await one(db,'SELECT coalesce(max(cycle),0)+1 AS cycle FROM enrollments WHERE student_id=? AND class_id=?',[pupil.id,id])).cycle;
   const e={id:enrollmentId,class_id:id,total};const admission=statement(db,"INSERT INTO enrollments(id,student_id,program_id,class_id,teacher_id,total,rate,status,cycle,created_at) VALUES(?,?,?,?,?,?,?,'active',?,?)",[enrollmentId,pupil.id,c.course_id,id,c.teacher_id,total,rate,cycle,stamp()]);const commands=await attachFuture(db,e,c.kind==='group'?[statement(db,"UPDATE tutoring_classes SET capacity=CASE WHEN capacity<50 AND capacity<=(SELECT count(*) FROM enrollments WHERE class_id=? AND status='active' AND closed_at IS NULL) THEN capacity+1 ELSE capacity END WHERE id=?",[id,id]),admission]:[admission]);commands.push(audit(db,m,'package.create',enrollmentId,'Paket siswa diaktifkan dan ditautkan ke pertemuan mendatang.'));await db.batch(commands);return {ok:true,id:enrollmentId};
  }
  if(method==='POST'&&sub==='meetings')return createMeeting(db,m,c,b);
 }
 if(resource==='packages'&&method==='PATCH'){
  admin(m);const e=await one(db,`${packageSelect} WHERE e.id=?`,[id]);if(!e)fail(404,'Paket siswa tidak ditemukan.');if(e.closed_at)fail(409,'Paket lama dikunci setelah diperpanjang.');
  if(e.class_id){const c=await classAccess(db,m,e.class_id);if(c.meeting_total!=null)fail(409,'Jumlah pertemuan mengikuti kelas dan tidak dapat diubah per siswa.');}
  const total=integer(b.total,'Jumlah pertemuan',1,200),rate=integer(b.rate,'Tarif siswa per sesi',0,10000000),billed=await one(db,"SELECT coalesce(sum(quantity),0) AS quantity FROM invoices WHERE enrollment_id=? AND status<>'void'",[id]);
  if(total<e.completed||total<e.reserved||total<billed.quantity)fail(409,'Jumlah paket tidak boleh lebih kecil dari sesi terpakai, terjadwal, atau sudah ditagihkan.');
  return guarded(db,m,'UPDATE enrollments SET total=?,rate=?,revision=revision+1 WHERE id=? AND revision=? AND closed_at IS NULL',[total,rate,id,revision(b)],'package.update',id,'Jumlah dan tarif paket diperbarui; tagihan lama tetap menggunakan nominal semula.');
 }
 if(resource==='meetings'){
  const x=await meetingAccess(db,m,id);if(method==='GET'){const roster=await all(db,'SELECT s.*,e.student_id,e.program_id,st.name AS student_name FROM sessions s JOIN enrollments e ON e.id=s.enrollment_id JOIN students st ON st.id=e.student_id WHERE s.class_meeting_id=? ORDER BY st.name',[id]);const attendance=await one(db,'SELECT a.*,(SELECT b.status FROM payroll_items i JOIN payroll_batches b ON b.id=i.batch_id WHERE i.attendance_id=a.id AND i.voided=0) AS payroll_status FROM teaching_attendance a WHERE meeting_id=?',[id]);return {meeting:x,roster,attendance};}if(method==='PATCH')return mutateMeeting(db,m,x,b);
  if(method==='POST'&&sub==='teaching-attendance')return claimTeaching(db,m,x,b);
 }
 if(resource==='teaching-attendance'&&method==='PATCH'){
  admin(m);const a=await one(db,'SELECT * FROM teaching_attendance WHERE id=?',[id]);if(!a)fail(404,'Absensi mengajar tidak ditemukan.');
  if(b.action==='pay'){
   if(a.status!=='approved')fail(409,'Setujui absensi mengajar sebelum mencatat pembayaran fee.');
   if(a.revision!==revision(b))fail(409,'Data sudah berubah. Muat ulang lalu coba lagi.','conflict');
   if(await one(db,'SELECT batch_id FROM payroll_items WHERE attendance_id=? AND voided=0',[id]))fail(409,'Fee ini sudah tercatat dalam pembayaran atau rekap.');
   const paidOn=validDate(b.paidOn);if(paidOn>today())fail(400,'Tanggal pembayaran tidak boleh di masa depan.');
   const method=choice(b.method,['Transfer bank','Tunai','Dompet digital'],'Metode'),reference=text(b.reference||'','Referensi pembayaran fee',200,false),batchId=key(b),meeting=await one(db,'SELECT date FROM class_meetings WHERE id=?',[a.meeting_id]);
   const commands=[statement(db,"INSERT INTO payroll_batches(id,teacher_id,period_start,period_end,due,total,status,paid_on,paid_at,method,reference,note,created_by,created_at) SELECT ?,teacher_id,?,?,?,fee_rate,'draft',?,?,?,?,?, ?,? FROM teaching_attendance WHERE id=? AND revision=? AND status='approved' AND NOT EXISTS(SELECT 1 FROM payroll_items WHERE attendance_id=? AND voided=0)",[batchId,meeting.date,meeting.date,paidOn,paidOn,stamp(),method,reference,'Pembayaran langsung per absensi',m.id,stamp(),id,a.revision,id]),statement(db,'INSERT INTO payroll_items(batch_id,attendance_id,fee_rate) SELECT ?,id,fee_rate FROM teaching_attendance WHERE id=? AND revision=? AND status=\'approved\'',[batchId,id,a.revision]),statement(db,"UPDATE payroll_batches SET status='paid' WHERE id=? AND EXISTS(SELECT 1 FROM payroll_items WHERE batch_id=?)",[batchId,batchId]),audit(db,m,'teaching.pay',id,'Pembayaran fee per absensi mengajar dicatat oleh admin.')];
   const results=await db.batch(commands);if(!results[0].meta?.changes||!results[1].meta?.changes||!results[2].meta?.changes)fail(409,'Fee gagal dicatat. Muat ulang lalu coba lagi.','conflict');return {ok:true,id};
  }
  if(await one(db,'SELECT batch_id FROM payroll_items WHERE attendance_id=? AND voided=0',[id]))fail(409,'Fee sudah masuk rekap pembayaran. Batalkan rekap draf terlebih dahulu.');
  const status=choice(b.action,['approve','reject'],'Tindakan')==='approve'?'approved':'rejected',note=text(b.note||'','Catatan pemeriksaan',1000,status==='rejected');
  return guarded(db,m,"UPDATE teaching_attendance SET status=?,review_note=?,reviewed_by=?,reviewed_at=?,revision=revision+1 WHERE id=? AND revision=? AND status IN ('pending','approved') AND NOT EXISTS(SELECT 1 FROM payroll_items WHERE attendance_id=? AND voided=0)",[status,note,m.id,stamp(),id,revision(b),id],'teaching.review',id,status==='approved'?'Absensi mengajar disetujui untuk perhitungan fee.':'Absensi mengajar dikembalikan kepada pengajar.');
 }
 if(resource==='payroll'){
  if(method==='GET'&&id){const batch=await one(db,'SELECT b.*,m.name AS teacher_name FROM payroll_batches b JOIN members m ON m.id=b.teacher_id WHERE b.id=?',[id]);if(!batch)fail(404,'Rekap fee tidak ditemukan.');if(m.role==='teacher'&&batch.teacher_id!==m.id)fail(403,'Rekap fee ini bukan milik Anda.','forbidden');const items=await all(db,'SELECT i.*,x.date,x.time,x.teacher_id,x.scheduled_teacher_id,c.name AS class_name,c.kind,a.note,planned.name AS scheduled_teacher_name FROM payroll_items i JOIN teaching_attendance a ON a.id=i.attendance_id JOIN class_meetings x ON x.id=a.meeting_id JOIN tutoring_classes c ON c.id=x.class_id LEFT JOIN members planned ON planned.id=x.scheduled_teacher_id WHERE i.batch_id=? ORDER BY x.date,x.time',[id]);return {batch,items};}
  admin(m);
  if(method==='POST'){
   const teacherId=await teacher(db,b.teacherId),from=validDate(b.from),to=validDate(b.to),due=validDate(b.due);if(from>to||Date.parse(to)-Date.parse(from)>366*86400000)fail(400,'Periode fee tidak valid.');
   const batchId=key(b),old=await one(db,'SELECT id FROM payroll_batches WHERE id=?',[batchId]);if(old)return {ok:true,id:old.id};
   const eligible=await all(db,"SELECT a.id,a.fee_rate,a.revision FROM teaching_attendance a JOIN class_meetings x ON x.id=a.meeting_id WHERE a.teacher_id=? AND a.status='approved' AND x.date BETWEEN ? AND ? AND NOT EXISTS(SELECT 1 FROM payroll_items i WHERE i.attendance_id=a.id AND i.voided=0)",[teacherId,from,to]);if(!eligible.length)fail(409,'Tidak ada absensi mengajar disetujui yang belum masuk rekap pada periode ini.');
   const commands=[statement(db,'INSERT INTO payroll_batches(id,teacher_id,period_start,period_end,due,total,created_by,created_at) VALUES(?,?,?,?,?,?,?,?)',[batchId,teacherId,from,to,due,eligible.reduce((sum,a)=>sum+a.fee_rate,0),m.id,stamp()])];
   for(const a of eligible)commands.push(statement(db,"INSERT INTO payroll_items(batch_id,attendance_id,fee_rate) SELECT ?,id,fee_rate FROM teaching_attendance WHERE id=? AND revision=? AND status='approved'",[batchId,a.id,a.revision]));
   commands.push(statement(db,'UPDATE payroll_batches SET total=(SELECT coalesce(sum(fee_rate),0) FROM payroll_items WHERE batch_id=?) WHERE id=?',[batchId,batchId]),audit(db,m,'payroll.create',batchId,'Rekap fee dibuat dari absensi mengajar yang disetujui; satu fee per pertemuan.'));await db.batch(commands);return {ok:true,id:batchId};
  }
  if(method==='PATCH'){
   if(b.action==='pay'){
    const paidOn=validDate(b.paidOn);if(paidOn>today())fail(400,'Tanggal pembayaran tidak boleh di masa depan.');
    return guarded(db,m,"UPDATE payroll_batches SET status='paid',paid_on=?,paid_at=?,reference=?,method=?,revision=revision+1 WHERE id=? AND revision=? AND status='draft'",[paidOn,stamp(),text(b.reference||'','Referensi pembayaran fee',200,false),choice(b.method,['Transfer bank','Tunai','Dompet digital'],'Metode'),id,revision(b)],'payroll.paid',id,'Pembayaran fee manual dicatat oleh admin.');
   }
   if(b.action==='void'){
    const nonce=uuid(),results=await db.batch([statement(db,"UPDATE payroll_batches SET status='void',note=?,mutation_id=?,revision=revision+1 WHERE id=? AND revision=? AND status='draft'",[text(b.reason,'Alasan pembatalan',1000),nonce,id,revision(b)]),statement(db,'UPDATE payroll_items SET voided=1 WHERE batch_id=? AND EXISTS(SELECT 1 FROM payroll_batches WHERE id=? AND mutation_id=?)',[id,id,nonce])]);if(!results[0].meta?.changes)fail(409,'Hanya rekap draf yang dapat dibatalkan.','conflict');await audit(db,m,'payroll.void',id,'Rekap draf dibatalkan; absensi kembali tersedia tanpa menghapus riwayat.').run();return {ok:true,id};
   }
  }
 }
 fail(404,'Fitur operasional tidak ditemukan.');
}

export async function renewPackage(db,m,enrollmentId,b){
 admin(m);const e=await one(db,`${packageSelect} WHERE e.id=?`,[enrollmentId]);if(!e)fail(404,'Paket tidak ditemukan.');
 if(e.revision!==revision(b))fail(409,'Paket telah berubah. Muat ulang.','conflict');
 if(e.class_id&&(await classAccess(db,m,e.class_id)).meeting_total!=null)fail(409,'Buat kelas lanjutan untuk siklus pertemuan berikutnya.');
 if(!e.student_active||e.closed_at||e.renewal_id||e.status!=='active'||e.completed<e.total)fail(409,'Perpanjangan membuat paket baru setelah seluruh sesi paket aktif selesai.');
 const id=key(b),existing=await one(db,'SELECT id FROM enrollments WHERE id=?',[id]);if(existing)return {ok:true,id};
 const total=resolvePackageTotal(b,readPackageSizes(e.class_package_sizes??e.course_package_sizes)),rate=integer(b.rate,'Tarif siswa per sesi',0,10000000);
 const commands=[
  statement(db,"UPDATE enrollments SET status='paused',closed_at=?,renewal_id=?,revision=revision+1 WHERE id=? AND revision=? AND closed_at IS NULL AND renewal_id IS NULL",[stamp(),id,e.id,revision(b)]),
  statement(db,"INSERT INTO enrollments(id,student_id,program_id,class_id,teacher_id,total,rate,status,cycle,created_at) SELECT ?,student_id,program_id,class_id,teacher_id,?,?,'active',cycle+1,? FROM enrollments WHERE id=? AND renewal_id=?",[id,total,rate,stamp(),e.id,id]),
 ];
 const result=await db.batch(await attachFuture(db,{id,class_id:e.class_id,total},commands));if(!result[0].meta?.changes)fail(409,'Paket telah berubah. Muat ulang.','conflict');await audit(db,m,'package.renew',id,'Paket baru dibuat; pertemuan, tagihan, dan laporan paket lama tetap disimpan.').run();return {ok:true,id};
}
