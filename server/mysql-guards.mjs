// MySQL DEV hosts may deny TRIGGER. These checks run on the same connection,
// inside the transaction and database-wide writer lock used by mysql-d1.
const immutableTables=new Set(['members','class_meetings','teaching_attendance','payroll_batches']);
const same=(a,b)=>a===b||(a==null&&b==null);
const changed=(a,b,fields)=>fields.some(key=>!same(a[key],b[key]));
const minute=alias=>`(CAST(substr(${alias}.time,1,2) AS SIGNED)*60+CAST(substr(${alias}.time,4,2) AS SIGNED))`;
const overlap=(a,b)=>`${minute(a)}<${minute(b)}+${b}.duration AND ${minute(a)}+${a}.duration>${minute(b)}`;
const pairKey=row=>JSON.stringify([row.batch_id,row.attendance_id]);

export function mysqlUpdateSelection(sql,args){
 const table=sql.match(/^UPDATE\s+`?(\w+)`?\s+SET\b/i)?.[1];
 if(!table||!immutableTables.has(table))return null;
 let quote='',depth=0,offset=0,where=-1;
 for(let i=0;i<sql.length;i++){
  const char=sql[i];
  if(quote){
   if(char==='\\'){i++;continue;}
   if(char===quote){if(sql[i+1]===quote)i++;else quote='';}
   continue;
  }
  if(char==="'"||char==='"'||char==='`'){quote=char;continue;}
  if(char==='(')depth++;
  else if(char===')')depth--;
  else if(depth===0&&/^WHERE\b/i.test(sql.slice(i))&&/\s/.test(sql[i-1]||'')){where=i;break;}
  if(char==='?')offset++;
 }
 return {table,where:where<0?'':sql.slice(where),args:where<0?[]:args.slice(offset)};
}

export async function beforeMysqlWrite(connection,sql,args){
 const table=sql.match(/^(?:INSERT\s+INTO|UPDATE)\s+`?(\w+)`?/i)?.[1];
 const selection=mysqlUpdateSelection(sql,args);
 let previous=[];
 if(selection){
  let extra='';
  if(table==='class_meetings')extra=',EXISTS(SELECT 1 FROM teaching_attendance a WHERE a.meeting_id=class_meetings.id) AS guard_claimed';
  if(table==='teaching_attendance')extra=",(status='approved' OR EXISTS(SELECT 1 FROM payroll_items i WHERE i.attendance_id=teaching_attendance.id AND i.voided=0)) AS guard_fee_locked";
  [previous]=await connection.execute(`SELECT *${extra} FROM \`${table}\` ${selection.where}`,selection.args);
  if(table==='payroll_batches'&&previous.some(row=>row.status==='paid'))throw new Error('Paid payroll is immutable');
 }
 let items;
 if(table==='payroll_items'&&/^INSERT\b/i.test(sql)){
  const [rows]=await connection.query('SELECT batch_id,attendance_id FROM payroll_items');
  items=new Set(rows.map(pairKey));
 }
 let initialTeachers;
 if(table==='class_meetings'&&/^INSERT\b/i.test(sql)){
  const [rows]=await connection.query('SELECT id FROM class_meetings WHERE scheduled_teacher_id IS NULL');
  initialTeachers=new Set(rows.map(row=>row.id));
 }
 return {table,previous,items,initialTeachers,insert:/^INSERT\b/i.test(sql)};
}

export async function afterMysqlWrite(connection,guard){
 if(guard.initialTeachers){
  const [rows]=await connection.query('SELECT id,teacher_id FROM class_meetings WHERE scheduled_teacher_id IS NULL AND teacher_id IS NOT NULL');
  for(const row of rows)if(!guard.initialTeachers.has(row.id))await connection.execute('UPDATE class_meetings SET scheduled_teacher_id=? WHERE id=?',[row.teacher_id,row.id]);
 }
 if(guard.table==='members'&&guard.insert){
  const [invalid]=await connection.query("SELECT 1 FROM members WHERE role NOT IN ('admin','teacher','student') LIMIT 1");
  if(invalid.length)throw new Error('Unsupported account role');
 }
 for(const before of guard.previous){
  const [[after]]=await connection.execute(`SELECT * FROM \`${guard.table}\` WHERE id=?`,[before.id]);
  if(!after)throw new Error('Record identity is immutable');
  if(guard.table==='members'&&changed(before,after,['role','active'])&&!['admin','teacher','student'].includes(after.role)&&(after.active!==0||after.role!==before.role))throw new Error('Unsupported account role');
  if(guard.table==='class_meetings'){
   if(before.scheduled_teacher_id!=null&&!same(before.scheduled_teacher_id,after.scheduled_teacher_id))throw new Error('Scheduled teacher is immutable');
   if(before.guard_claimed&&changed(before,after,['teacher_id','fee_override','date','time','duration','class_id']))throw new Error('Claimed meeting assignment is immutable');
  }
  if(guard.table==='teaching_attendance'&&before.guard_fee_locked&&changed(before,after,['fee_rate','teacher_id','meeting_id']))throw new Error('Approved fee is immutable');
 }
 if(guard.items){
  const [invalid]=await connection.query(`SELECT i.batch_id,i.attendance_id FROM payroll_items i
   LEFT JOIN teaching_attendance a ON a.id=i.attendance_id LEFT JOIN class_meetings m ON m.id=a.meeting_id LEFT JOIN payroll_batches b ON b.id=i.batch_id
   WHERE i.voided=0 AND (a.id IS NULL OR a.status<>'approved' OR b.status<>'draft' OR a.teacher_id<>b.teacher_id OR m.date NOT BETWEEN b.period_start AND b.period_end OR i.fee_rate<>a.fee_rate)`);
  if(invalid.some(row=>!guard.items.has(pairKey(row))))throw new Error('Fee attendance is not eligible');
 }
}

export async function validateMysqlState(connection,touched){
 const checks=[];
 if(touched.has('members'))checks.push(["SELECT 1 FROM members WHERE role NOT IN ('admin','teacher','student') AND active<>0 LIMIT 1",'Unsupported account role']);
 if(touched.has('enrollments')||touched.has('tutoring_classes')){
  checks.push([`SELECT 1 FROM enrollments e LEFT JOIN tutoring_classes c ON c.id=e.class_id WHERE e.class_id IS NOT NULL AND e.status='active' AND e.closed_at IS NULL AND (c.id IS NULL OR c.course_id<>e.program_id) LIMIT 1`,'Package course mismatch']);
  checks.push([`SELECT 1 FROM tutoring_classes c JOIN enrollments e ON e.class_id=c.id AND e.status='active' AND e.closed_at IS NULL GROUP BY c.id,c.capacity HAVING count(*)>c.capacity LIMIT 1`,'Class capacity exceeded']);
 }
 if(touched.has('class_meetings'))checks.push([`SELECT 1 FROM class_meetings a JOIN class_meetings b ON a.id<b.id AND a.teacher_id=b.teacher_id AND a.date=b.date WHERE a.status<>'cancelled' AND b.status<>'cancelled' AND ${overlap('a','b')} LIMIT 1`,'Teacher schedule collision']);
 if(touched.has('sessions')||touched.has('enrollments')){
  checks.push([`SELECT 1 FROM enrollments e JOIN sessions s ON s.enrollment_id=e.id AND (s.status='done' OR (s.status='scheduled' AND s.closed_at IS NULL)) GROUP BY e.id,e.total HAVING count(*)>e.total LIMIT 1`,'Package capacity exceeded']);
  checks.push([`SELECT 1 FROM sessions a JOIN enrollments ae ON ae.id=a.enrollment_id JOIN enrollments be ON be.student_id=ae.student_id JOIN sessions b ON b.enrollment_id=be.id AND b.id<>a.id AND b.date=a.date WHERE a.status='scheduled' AND a.closed_at IS NULL AND b.status<>'cancelled' AND b.closed_at IS NULL AND ${overlap('a','b')} LIMIT 1`,'Student schedule collision']);
  checks.push([`SELECT 1 FROM sessions s JOIN enrollments e ON e.id=s.enrollment_id LEFT JOIN class_meetings m ON m.id=s.class_meeting_id WHERE s.class_meeting_id IS NOT NULL AND (m.id IS NULL OR NOT(m.class_id <=> e.class_id)) LIMIT 1`,'Meeting package mismatch']);
 }
 if(touched.has('teaching_attendance')||touched.has('class_meetings'))checks.push([`SELECT 1 FROM teaching_attendance a LEFT JOIN class_meetings m ON m.id=a.meeting_id WHERE m.id IS NULL OR NOT(a.teacher_id <=> m.teacher_id) LIMIT 1`,'Fee attendance is not eligible']);
 for(const [sql,message] of checks){const [rows]=await connection.query(sql);if(rows.length)throw new Error(message);}
}
