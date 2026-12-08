// Demo fixtures are written exclusively through Wrangler's local D1 command.
import './sites-env.mjs';
import {mkdir,writeFile,access} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {resolve} from 'node:path';
import {hashPassword} from '../server/auth.mjs';
import {QUESTION_BANK} from '../server/questions.mjs';
import {grade,today} from '../server/domain.mjs';

if(process.argv.length>2)throw new Error('Perintah demo hanya mendukung database lokal, tanpa argumen.');
await access('dist/server/wrangler.json');
const accounts=[
 {id:'dea00001-0000-4000-8000-000000000001',loginId:'admin',role:'admin',label:'Admin',name:'Admin Demo Abdiajar',email:'admin@abdiajar.test',password:'DemoAdmin2026!!'},
 {id:'dea00001-0000-4000-8000-000000000002',loginId:'pengajar',role:'teacher',label:'Pengajar',name:'Kak Nabila (Demo)',email:'pengajar@abdiajar.test',password:'DemoPengajar2026!'},
 {id:'dea00001-0000-4000-8000-000000000003',loginId:'siswa',role:'student',label:'Siswa',name:'Raka Pratama (Demo)',email:'siswa@abdiajar.test',password:'DemoSiswa2026!!'},
];
const [admin,teacher,student]=accounts;
const pupil='dea00002-0000-4000-8000-000000000001';
const math='dea00003-0000-4000-8000-000000000001',tahsin='dea00003-0000-4000-8000-000000000002';
const now=Date.now(),stamp=new Date(now).toISOString(),day=today();
const date=offset=>{const d=new Date(day+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+offset);return d.toISOString().slice(0,10);};
const period=new Date(day+'T12:00:00Z').toLocaleDateString('id-ID',{month:'long',year:'numeric',timeZone:'Asia/Jakarta'});
const value=v=>v===null?'NULL':typeof v==='number'?String(v):"'"+String(v).replaceAll("'","''")+"'";
const sql=[];
function insert(table,row,{suffix='',ignore=true}={}){sql.push(`INSERT ${ignore?'OR IGNORE ':''}INTO ${table} (${Object.keys(row).join(',')}) VALUES (${Object.values(row).map(value).join(',')})${suffix};`);}
for(const a of accounts){
 insert('members',{id:a.id,email:a.email,name:a.name,role:a.role,active:1,created_at:stamp},{ignore:false,suffix:' ON CONFLICT(id) DO UPDATE SET name=excluded.name,role=excluded.role,active=1'});
 insert('auth_login_ids',{member_id:a.id,login_id:a.loginId},{ignore:false,suffix:' ON CONFLICT(member_id) DO UPDATE SET login_id=excluded.login_id'});
 insert('auth_credentials',{member_id:a.id,password_hash:await hashPassword(a.password),version:1,updated_at:now},{ignore:false,suffix:' ON CONFLICT(member_id) DO UPDATE SET password_hash=excluded.password_hash,version=auth_credentials.version+1,updated_at=excluded.updated_at'});
 sql.push(`DELETE FROM auth_sessions WHERE member_id=${value(a.id)};`);
 sql.push(`UPDATE auth_tokens SET consumed_at=${now},consume_nonce='demo-reset' WHERE member_id=${value(a.id)} AND consumed_at IS NULL;`);
}
insert('students',{id:pupil,name:student.name,grade:'6 SD',school:'SD Nusantara (Demo)',student_email:student.email,active:1,goal:3,created_at:stamp});
for(const [id,program,rate] of [[math,'math',75000],[tahsin,'tahsin',65000]])insert('enrollments',{id,student_id:pupil,program_id:program,teacher_id:teacher.id,total:8,rate,status:'active',created_at:stamp});
const sessions=[
 ['01',math,-7,'16:00','done','Pecahan senilai sudah dipahami. Latihan penjumlahan pecahan perlu diulang.'],
 ['02',math,-3,'16:00','done','Raka mampu menyelesaikan 8 dari 10 soal pecahan. Lanjut ke soal cerita.'],
 ['03',math,-1,'16:00','scheduled',''],
 ['04',math,1,'16:00','scheduled',''],
 ['05',math,3,'16:00','scheduled',''],
 ['06',tahsin,-5,'15:00','done','Makhraj huruf semakin jelas. Murajaah nun sukun dan tanwin.'],
 ['07',tahsin,2,'15:00','scheduled',''],
];
for(const [n,enrollment,offset,time,status,journal] of sessions)insert('sessions',{id:'dea00004-0000-4000-8000-0000000000'+n,enrollment_id:enrollment,date:date(offset),time,duration:60,mode:'Tatap muka',location:'Ruang belajar Abdiajar (Demo)',note:offset===-1?'Sesi demo yang sudah lewat: pengajar dapat mencoba menulis jurnal dan menyelesaikan sesi.':'Jadwal contoh untuk mencoba fitur belajar.',journal,status,attendance:status==='done'?'present':'unrecorded',attendance_note:status==='done'?'Contoh absensi sesi selesai.':'',attendance_at:status==='done'?stamp:null,attendance_by:status==='done'?teacher.id:null,report_progress:journal,report_at:status==='done'?stamp:null,report_by:status==='done'?teacher.id:null,created_by:admin.id,created_at:stamp,completed_at:status==='done'?new Date(date(offset)+'T17:00:00+07:00').toISOString():null});
const invoices=[
 ['01',math,75000,'Paket Matematika — Demo Lunas','paid',-10,'DEMO-LUNAS-001'],
 ['02',math,75000,'Paket Matematika — Demo Verifikasi','pending',1,'DEMO-KONFIRMASI-001'],
 ['03',math,75000,'Paket Matematika — Demo Belum Dibayar','unpaid',7,''],
 ['04',tahsin,65000,'Paket Tahsin — Demo Belum Dibayar','unpaid',9,''],
];
for(const [n,enrollment,rate,title,status,due,reference] of invoices)insert('invoices',{id:'dea00005-0000-4000-8000-0000000000'+n,number:'INV-DEMO-'+n,enrollment_id:enrollment,title,quantity:2,rate,amount:2*rate,due:date(due),period,status,reference,method:reference?'Transfer bank':'',note:'SIMULASI LOKAL. Tidak ada uang yang dibayarkan. Gunakan referensi DEMO saat mencoba konfirmasi.',created_by:admin.id,created_at:stamp,paid_at:status==='paid'?new Date(date(-10)+'T12:00:00+07:00').toISOString():null});
insert('schedule_requests',{id:'dea00006-0000-4000-8000-000000000001',enrollment_id:math,session_id:'dea00004-0000-4000-8000-000000000005',session_revision:0,date:date(4),time:'16:00',duration:60,mode:'Tatap muka',reason:'Contoh pengajuan siswa: jadwal kegiatan sekolah. Pengajar dapat mencoba menyetujui atau menolak.',status:'pending',created_by:student.id,created_at:stamp});
for(const [n,type,offset,correctCount] of [['01','matematika',-14,15],['02','matematika',-7,23],['03','matematika',-2,27],['04','literasi',-4,12]]){
 const qs=QUESTION_BANK[type],answers=Object.fromEntries(qs.map((q,i)=>[i,i<correctCount?q.a:q.a.length===1?[(q.a[0]+1)%q.o.length]:[q.a[0]]]));
 const started=Date.parse(date(offset)+'T09:00:00+07:00'),duration=(type==='matematika'?75:45)*60000,g=grade(type,answers,qs);
 insert('attempts',{id:'dea00007-0000-4000-8000-0000000000'+n,user_id:'member:'+student.id,student_id:pupil,type,status:'submitted',started,deadline:started+duration,answers:JSON.stringify(answers),questions_json:JSON.stringify(qs),flags:'[]',current:qs.length-1,correct:g.correct,score:g.score,submitted:started+duration-60000,revision:1});
}
insert('material_reads',{user_id:'member:'+student.id,material_id:'pecahan',created_at:stamp});
insert('settings',{id:'org',name:'Abdiajar',payment_instructions:'SIMULASI LOKAL: tidak perlu transfer uang. Pilih Transfer bank dan masukkan referensi DEMO untuk mencoba konfirmasi. Admin demo dapat memverifikasi.',support_url:'https://abdiajar.framer.ai/'});
insert('audit_log',{id:randomUUID(),member_id:admin.id,action:'demo.local-seed',entity_id:pupil,description:'Akun dan contoh kelas, jadwal, tagihan, serta hasil tryout demo lokal disiapkan.',created_at:stamp});
await mkdir('outputs',{recursive:true});
const sqlFile=resolve('outputs/demo-local.sql');await writeFile(sqlFile,sql.join('\n'),{mode:0o600});
const result=spawnSync(process.execPath,['--import','./scripts/sites-env.mjs','./node_modules/wrangler/bin/wrangler.js','d1','execute','DB','--local','--config','dist/server/wrangler.json','--persist-to','.wrangler/state','--file',sqlFile],{stdio:'inherit'});
if(result.error)throw result.error;if(result.status!==0)process.exit(result.status||1);
const credentials=['AKUN DEMO ABDIAJAR — HANYA LOCALHOST','http://localhost:3000','',...accounts.map(a=>`${a.label}\nID login: ${a.loginId}\nEmail kontak: ${a.email}\nPassword: ${a.password}\n`),'Semua akun terhubung ke Raka Pratama (Demo), kelas Matematika dan Tahsin.','Data mencakup jadwal, jurnal, pengajuan, tagihan, dan hasil tryout.','Pengajar dapat menyelesaikan sesi yang sudah lewat atau menyetujui pengajuan.','Siswa dapat mencoba konfirmasi tagihan yang belum dibayar.','Admin dapat mencoba verifikasi tagihan yang menunggu.','Pembayaran online memerlukan konfigurasi Midtrans terpisah.','Menjalankan ulang demo:local mereset password/sesi ketiga akun demo. Data contoh tidak diduplikasi dan perubahan data yang sudah dicoba dipertahankan.','Database online dan akun pribadi tidak diubah.'].join('\n');
await writeFile('outputs/akun-demo-local.txt',credentials,{mode:0o600});
console.log('\n'+credentials);
