import {fail,text} from './domain.mjs';

const messages={
 'class.create':'Kelas baru dibuat.','class.update':'Informasi kelas diperbarui.','class.complete-plan':'Jadwal kelas dilengkapi.',
 'course.update':'Informasi kursus diperbarui.','meeting.create':'Pertemuan kelas dijadwalkan.','meeting.update':'Jadwal pertemuan diperbarui.',
 'meeting.assign-teacher':'Pengajar pertemuan diubah.','meeting.cancel':'Pertemuan kelas dibatalkan.','meeting.finish':'Pertemuan kelas selesai.',
 'package.create':'Siswa ditambahkan ke kelas.','package.update':'Paket pertemuan diperbarui.','package.renew':'Paket pertemuan diperpanjang.',
 'session.attendance':'Absensi siswa dicatat.','session.complete':'Laporan belajar diterbitkan.','session.journal':'Laporan belajar diperbarui.',
 'request.create':'Pengajuan jadwal baru dibuat.','request.withdraw':'Pengajuan jadwal ditarik.','request.approve':'Pengajuan jadwal disetujui.','request.reject':'Pengajuan jadwal ditolak.',
 'student.goal':'Target belajar siswa diperbarui.','invoice.create':'Tagihan siswa dibuat.','invoice.confirm':'Siswa mengonfirmasi pembayaran.',
 'invoice.manual-payment':'Pembayaran siswa dicatat.','invoice.verify':'Pembayaran siswa dinyatakan lunas.','invoice.reject':'Konfirmasi pembayaran siswa ditolak.',
 'tryout.create':'Tryout baru diterbitkan.','tryout.publish':'Tryout diterbitkan kembali.','tryout.pause':'Tryout dijeda.',
 'tryout.submit':'Siswa menyelesaikan tryout.',
 'teaching.claim':'Pengajar mengajukan absensi mengajar.','teaching.review':'Absensi mengajar diperiksa admin.',
 'payroll.create':'Rekap fee pengajar dibuat.','payroll.paid':'Fee pengajar dicatat sudah dibayar.',
 'member.update':'Akses akun Anda diperbarui.','auth.admin-password':'Password akun Anda diperbarui oleh admin.'
};
const adminActions=['teaching.claim','session.attendance','session.complete','session.journal','request.create','request.withdraw','student.goal','invoice.confirm','tryout.create','tryout.publish','tryout.pause','tryout.submit'];
const teacherActions=['class.create','class.update','class.complete-plan','course.update','meeting.create','meeting.update','meeting.assign-teacher','meeting.cancel','meeting.finish','package.create','package.update','package.renew','request.create','request.withdraw','request.approve','request.reject','student.goal','tryout.submit','teaching.review','payroll.create','payroll.paid','member.update','auth.admin-password'];
const studentActions=['class.create','class.update','class.complete-plan','meeting.create','meeting.update','meeting.assign-teacher','meeting.cancel','meeting.finish','package.create','package.update','package.renew','session.attendance','session.complete','session.journal','request.approve','request.reject','invoice.create','invoice.manual-payment','invoice.verify','invoice.reject','tryout.create','tryout.publish','tryout.pause','member.update','auth.admin-password'];
const query=(db,sql,args=[])=>db.prepare(sql).bind(...args);

function audience(m){
 if(m.role==='admin')return {actions:adminActions,actors:['teacher','student'],scope:'1=1',args:[]};
 if(m.role==='teacher')return {actions:teacherActions,actors:['admin','student'],scope:`(
  a.entity_id=?
  OR EXISTS(SELECT 1 FROM tutoring_classes c WHERE c.teacher_id=? AND (
   a.entity_id=c.id OR a.entity_id=c.course_id
   OR EXISTS(SELECT 1 FROM class_meetings cm WHERE cm.class_id=c.id AND cm.id=a.entity_id)
   OR EXISTS(SELECT 1 FROM teacher_tryouts t WHERE t.class_id=c.id AND t.id=a.entity_id)
   OR EXISTS(SELECT 1 FROM enrollments e WHERE e.class_id=c.id AND (
    a.entity_id=e.id OR a.entity_id=e.student_id
    OR EXISTS(SELECT 1 FROM sessions s WHERE s.enrollment_id=e.id AND s.id=a.entity_id)
    OR EXISTS(SELECT 1 FROM schedule_requests r WHERE r.enrollment_id=e.id AND r.id=a.entity_id)
   ))
  ))
  OR EXISTS(SELECT 1 FROM class_meetings cm WHERE cm.id=a.entity_id AND (cm.teacher_id=? OR cm.scheduled_teacher_id=?))
  OR EXISTS(SELECT 1 FROM teaching_attendance ta WHERE ta.id=a.entity_id AND ta.teacher_id=?)
  OR EXISTS(SELECT 1 FROM payroll_batches p WHERE p.id=a.entity_id AND p.teacher_id=?)
 )`,args:[m.id,m.id,m.id,m.id,m.id,m.id]};
 return {actions:studentActions,actors:['admin','teacher'],scope:`(
  a.entity_id=?
  OR EXISTS(SELECT 1 FROM students st JOIN enrollments e ON e.student_id=st.id WHERE st.student_email=? AND (
   a.entity_id=st.id OR a.entity_id=e.id OR a.entity_id=e.class_id
   OR EXISTS(SELECT 1 FROM class_meetings cm WHERE cm.class_id=e.class_id AND cm.id=a.entity_id)
   OR EXISTS(SELECT 1 FROM sessions s WHERE s.enrollment_id=e.id AND s.id=a.entity_id)
   OR EXISTS(SELECT 1 FROM schedule_requests r WHERE r.enrollment_id=e.id AND r.id=a.entity_id)
   OR EXISTS(SELECT 1 FROM invoices i WHERE i.enrollment_id=e.id AND i.id=a.entity_id)
   OR EXISTS(SELECT 1 FROM teacher_tryouts t WHERE t.class_id=e.class_id AND t.id=a.entity_id)
  ))
 )`,args:[m.id,m.email]};
}

export async function listNotifications(db,m){
 const {actions,actors,scope,args}=audience(m);
 const placeholders=values=>values.map(()=>'?').join(',');
 const rows=(await query(db,`SELECT a.id,a.action,a.created_at,actor.name AS actor_name,actor.role AS actor_role,n.read_at
  FROM audit_log a JOIN members actor ON actor.id=a.member_id
  LEFT JOIN notification_reads n ON n.member_id=? AND n.audit_id=a.id
  WHERE a.member_id<>? AND actor.role IN (${placeholders(actors)}) AND a.action IN (${placeholders(actions)}) AND ${scope}
  ORDER BY a.created_at DESC,a.id DESC LIMIT 40`,[m.id,m.id,...actors,...actions,...args]).all()).results;
 return rows.map(row=>({id:row.id,message:messages[row.action],actor:row.actor_name,role:row.actor_role,createdAt:row.created_at,readAt:row.read_at||null}));
}

export async function markNotificationRead(db,m,value){
 const id=text(value,'Notifikasi',100),visible=(await listNotifications(db,m)).some(item=>item.id===id);
 if(!visible)fail(404,'Notifikasi tidak ditemukan.');
 const readAt=new Date().toISOString();
 await query(db,'INSERT OR IGNORE INTO notification_reads(member_id,audit_id,read_at) VALUES(?,?,?)',[m.id,id,readAt]).run();
 return {ok:true,id,readAt};
}
