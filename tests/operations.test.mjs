import {test} from 'node:test';
import assert from 'node:assert/strict';
import {portalFixture,exampleData} from './portal-fixture.mjs';

function data(){const d=exampleData();d.user.role='admin';d.school={period:{from:'2026-11-01',to:'2026-12-03'},summary:{active_students:12,active_classes:3,outstanding:300000,pending_attendance:1},classes:[{id:'group',course_id:'math',course_name:'Matematika',name:'Grup <script>unsafe</script>',kind:'group',capacity:2,fee_rate:60000,status:'active',teacher_name:'Tutor A'}],packages:[{id:'package-a',student_id:'student-raka',student_name:'Raka',class_id:'group',class_name:'Grup A',total:4,completed:3,status:'active',student_active:1,cycle:1}],upcoming:[],meetings:[],attendance:[],batches:[],invoices:[],lowPackages:[]};return d;}

test('Admin dashboard reports the institution rather than only the selected pupil',()=>{
 const d=data(),page=portalFixture({data:d}),html=page.run('ops.adminDashboard()');
 assert.match(html,/Ringkasan Kegiatan/);assert.match(html,/Siswa aktif/);assert.match(html,/>12</);assert.match(html,/Fee siap direkap/);assert.doesNotMatch(html,/Tagihan belum lunas/);assert.match(html,/Satu|satu/);
 for(const route of ['kursus','pertemuan','fee'])assert.match(html,new RegExp('data-id="'+route+'"'));
 assert.match(html,/Pengelolaan admin/);assert.doesNotMatch(html,/ops-admin-hub/);
});

test('One admin panel exposes all operational destinations without duplicate class or teaching menus',()=>{
 const page=portalFixture({data:data()}),items=page.run('navItems()');
 assert.equal(items[0][1],'Beranda');
 for(const route of ['kursus','pertemuan','fee'])assert.equal(items.filter(item=>item[0]===route).length,1);
 assert.equal(items.some(item=>['jadwal','kelas'].includes(item[0])),false);
 assert.equal(items.find(item=>item[0]==='fee')[1],'Fee Pengajar');
 page.location.hash='#absensi';assert.equal(page.run('pageLabel()'),'Absensi per siswa');
});

test('An empty admin workspace gives a direct start without sample records',()=>{
 const d=data();d.students=[];d.school.classes=[];d.school.packages=[];d.school.summary={};
 const page=portalFixture({data:d}),html=page.run('dashboard()');
 assert.match(html,/Mulai dari data siswa/);assert.match(html,/data-action="student-form"/);assert.match(html,/Belum ada pertemuan mendatang/);assert.doesNotMatch(html,/QA|Demo|hero/);
 const nav=page.run("sidebarLinks(navItems(),'ringkasan',0)");
 assert.doesNotMatch(nav,/<details|Menu lainnya|Materi Belajar|Pengaturan/);assert.match(nav,/Akses Akun/);
 assert.ok(nav.indexOf('href="#murid"')<nav.indexOf('href="#akses"'));
});

test('Teacher overview uses all own assignments rather than the selected pupil',()=>{
 const d=data();d.user.role='teacher';d.school.upcoming=[{id:'mine',teacher_id:d.user.id,class_name:'Kelas saya',date:'2026-12-10',time:'10:00',duration:60,participants:2,kind:'group',status:'scheduled'},{id:'other',teacher_id:'other',class_name:'Kelas guru lain'}];
 const page=portalFixture({data:d}),html=page.run('dashboard()');
 assert.match(html,/Ringkasan mengajar/);assert.match(html,/Kelas saya/);assert.doesNotMatch(html,/Kelas guru lain|Belajar dengan nyaman/);
});

test('Teacher absences list only meetings assigned to that teacher, including backups',async()=>{
 const d=data();d.user.role='teacher';d.school.upcoming=[{id:'own',class_id:'own-class',teacher_id:d.user.id,class_name:'Kelas sendiri',date:'2099-01-01',time:'10:00',duration:60,participants:1,kind:'private',status:'scheduled'},{id:'backup',class_id:'backup-class',teacher_id:d.user.id,scheduled_teacher_id:'other',class_name:'Kelas pengganti',date:'2099-01-02',time:'10:00',duration:60,participants:1,kind:'private',status:'scheduled'},{id:'other',class_id:'other-class',teacher_id:'other',class_name:'Kelas tutor lain',date:'2099-01-03',time:'10:00',duration:60,participants:1,kind:'private',status:'scheduled'}];
 const page=portalFixture({data:d,fetch:async()=>Response.json({meetings:d.school.upcoming.filter(x=>x.teacher_id===d.user.id)})});assert.match(page.run('ops.meetingsPage()'),/Memuat kelas dan pertemuan/);await new Promise(resolve=>setImmediate(resolve));let html=page.run('ops.meetingsPage()');assert.match(html,/Pilih kelas/);assert.match(html,/Kelas sendiri/);assert.match(html,/Kelas pengganti/);assert.doesNotMatch(html,/Kelas tutor lain|Pertemuan mendatang|Laporan harian/);
 page.context.classEvent={target:{name:'classId',value:'backup-class',closest:()=>({dataset:{form:'op-attendance-class'}})}};
 page.run('ops.handleChange(classEvent)');html=page.run('ops.meetingsPage()');assert.match(html,/Kelas pengganti/);assert.match(html,/Pengajar pengganti/);assert.doesNotMatch(html,/data-id="own"|data-id="other"/);
 page.context.classEvent.target.value='';page.run('ops.handleChange(classEvent)');assert.doesNotMatch(page.run('ops.meetingsPage()'),/Pertemuan mendatang/);
});

test('Cancelling a student attendance form returns to the attendance list',async()=>{
 const d=data();d.user.role='teacher';const meeting={id:'own',class_id:'group',class_name:'Grup A',teacher_id:d.user.id,date:'2099-01-01',time:'10:00',duration:60,status:'scheduled',fee_rate:60000};
 const page=portalFixture({data:d,fetch:async()=>Response.json({meeting,roster:[{id:'lesson',student_name:'Adam',attendance:'unrecorded',status:'scheduled',revision:1}],attendance:null})});
 await page.event('op-meeting','own');await page.event('op-attendance','lesson');
 assert.match(page.nodes.get('#modal-root').innerHTML,/data-action="op-attendance-cancel"/);
 await page.event('op-attendance-cancel','');
 assert.equal(page.location.hash,'#pertemuan');assert.equal(page.nodes.get('#modal-root').innerHTML,'');
});

test('Cancelling a teaching attendance form returns to the attendance list',async()=>{
 const d=data();d.user.role='teacher';const meeting={id:'own',class_id:'group',class_name:'Grup A',teacher_id:d.user.id,date:'2020-01-01',time:'10:00',duration:60,status:'scheduled',fee_rate:100000,revision:1};
 const page=portalFixture({data:d,fetch:async()=>Response.json({meeting,roster:[{id:'lesson',student_name:'Adam',attendance:'present',status:'scheduled',revision:1}],attendance:null})});
 await page.event('op-meeting','own');await page.event('op-claim-form','own');
 assert.match(page.nodes.get('#modal-root').innerHTML,/data-action="op-attendance-cancel"/);
 await page.event('op-attendance-cancel','');
 assert.equal(page.location.hash,'#pertemuan');assert.equal(page.nodes.get('#modal-root').innerHTML,'');
});

test('Teacher attendance list shows only attendance even when a prior report exists',async()=>{
 const d=data();d.user.role='teacher';const meeting={id:'own',class_id:'group',class_name:'Grup A',teacher_id:d.user.id,date:'2020-01-01',time:'10:00',duration:60,status:'done',fee_rate:60000};
 const page=portalFixture({data:d,fetch:async()=>Response.json({meeting,roster:[{id:'lesson',student_name:'Adam',attendance:'present',status:'done',closed_at:'2020-01-01T04:00:00Z',report_at:'2020-01-01T04:00:00Z',report_topic:'Materi lama',report_score:80,revision:2}],attendance:null})});
 await page.event('op-meeting','own');let html=page.nodes.get('#modal-root').innerHTML;
 assert.match(html,/Absensi siswa|Pertemuan ditutup/);
 assert.doesNotMatch(html,/Tulis laporan|Perbarui laporan|Laporan terbit|Materi lama|Nilai evaluasi|data-action="op-lesson"/);
});

test('Teacher class list ends at a read-only meeting list for its own class',async()=>{
 const d=data();d.user.role='teacher';d.user.id='teacher-a';d.school.classes=[{...d.school.classes[0],id:'own',name:'Kelas Saya',teacher_id:'teacher-a'},{...d.school.classes[0],id:'other',name:'Kelas Pengajar Lain',teacher_id:'teacher-b'}];
 d.school.upcoming=[{id:'own-meeting',teacher_id:'teacher-a',class_id:'own',class_name:'Kelas Saya',date:'2099-01-01',time:'10:00',duration:60,participants:1,kind:'private',status:'scheduled'},{id:'other-meeting',teacher_id:'teacher-b',class_id:'other',class_name:'Kelas Pengajar Lain',date:'2099-01-01',time:'12:00',duration:60,participants:1,kind:'private',status:'scheduled'}];
 const page=portalFixture({data:d,fetch:async()=>Response.json({meetings:[{id:'own-meeting',class_id:'own',date:'2099-01-01',time:'10:00',duration:60,status:'scheduled',teacher_name:'Pengajar A'}]})});let html=page.run('ops.coursesPage()');assert.match(html,/Kelas Saya/);assert.doesNotMatch(html,/Kelas Pengajar Lain/);
 await page.event('op-class','other');assert.equal(page.nodes.get('#modal-root')?.innerHTML||'','');
 await page.event('op-class-schedule','other');assert.equal(page.nodes.get('#modal-root')?.innerHTML||'','');
 await page.event('op-class','own');await page.event('op-class-schedule','own');html=page.nodes.get('#modal-root').innerHTML;
 assert.match(html,/1 Januari 2099/);assert.doesNotMatch(html,/Buka absensi|data-action="op-meeting"|Edit jadwal|Atur pengajar|Atur jadwal/);
 assert.equal(page.location.hash,'#ringkasan');
});

test('Student account choices exclude accounts already linked to another active pupil',()=>{
 const d=data();d.members=[{id:'one',email:'one@test.id',loginId:'siswa-1',name:'Siswa Satu',role:'student',active:1},{id:'two',email:'two@test.id',loginId:'siswa-2',name:'Siswa Dua',role:'student',active:1}];d.students=[{id:'pupil',name:'Satu',active:1,student_email:'one@test.id'}];
 const page=portalFixture({data:d});page.run('studentForm()');
 const html=page.nodes.get('#modal-root').innerHTML;
 assert.match(html,/ID login siswa/);assert.match(html,/Nomor WhatsApp/);assert.doesNotMatch(html,/Akun login siswa|Tautkan nanti/);assert.doesNotMatch(html,/value="one@test.id"/);
 page.run("studentForm('pupil')");assert.match(page.nodes.get('#modal-root').innerHTML,/value="one@test.id" selected/);
});

test('Admin monitoring opens per class and shows pupil attendance without a period filter',async()=>{
 const d=data();d.school.meetings=[{id:'meeting',class_id:'group',class_name:'Grup A',kind:'group',teacher_name:'Tutor A',date:'2026-12-01',time:'08:00',duration:60,participants:2,present_count:1,absent_count:1,unrecorded_count:0,report_count:1,status:'done',teaching_status:'pending'}];
 const page=portalFixture({data:d,fetch:async()=>Response.json({meetings:d.school.meetings})});let html=page.run('ops.meetingsPage()');assert.match(html,/Laporan/);assert.doesNotMatch(html,/ops-period|Hadir\/terlambat/);await page.event('op-class-meetings','group');html=page.run('ops.meetingsPage()');
 assert.match(html,/Semua pertemuan/);assert.doesNotMatch(html,/ops-period|Tampilkan periode|Mode pantau: pengisian absensi|Belum dicatat <strong>|Laporan terbit <strong>/);assert.match(html,/Matematika · Grup · Tutor A · 1 siswa/);assert.match(html,/Hadir\/terlambat <strong>1/);assert.match(html,/Izin\/sakit\/tanpa keterangan <strong>1/);assert.match(html,/Absensi mengajar menunggu admin/);
});

test('Admin report meetings are ordered by proximity to the current time',async()=>{
 const d=data(),meetings=['2099-02-01','2099-01-01','2099-01-15'].map((date,i)=>({id:'meeting-'+i,class_id:'group',class_name:'Grup A',kind:'group',teacher_name:'Tutor A',date,time:'10:00',duration:60,participants:2,status:'scheduled'}));
 const page=portalFixture({data:d,fetch:async()=>Response.json({meetings})});await page.event('op-class-meetings','group');const html=page.run('ops.meetingsPage()');
 assert.ok(html.indexOf('1 Januari 2099')<html.indexOf('15 Januari 2099'));
 assert.ok(html.indexOf('15 Januari 2099')<html.indexOf('1 Februari 2099'));
});

test('Meeting and report details show loading while the server responds',async()=>{
 const d=data();let finish;const response=new Promise(resolve=>{finish=resolve;});
 const page=portalFixture({data:d,fetch:async url=>url.includes('meeting-history')?response:Response.json({meeting:{id:'meeting',class_id:'group',class_name:'Grup A',kind:'group',date:'2099-01-01',time:'10:00',duration:60,status:'scheduled',fee_rate:60000},roster:[],attendance:null})});
 const loading=page.event('op-class-meetings','group');
 assert.match(page.nodes.get('#modal-root').innerHTML,/role="status" aria-live="polite"/);
 assert.match(page.nodes.get('#modal-root').innerHTML,/Menyiapkan laporan kelas/);
 finish(Response.json({meetings:[]}));await loading;
 const detail=page.event('op-meeting','meeting');
 assert.match(page.nodes.get('#modal-root').innerHTML,/Menyiapkan absensi siswa/);
 await detail;
});

test('Failed detail loading shows a dismissible error',async()=>{
 const page=portalFixture({data:data(),fetch:async()=>{throw new Error('Koneksi terputus');}});
 await page.event('op-class-schedule','group');
 const html=page.nodes.get('#modal-root').innerHTML;
 assert.match(html,/Gagal memuat data/);
 assert.match(html,/Koneksi terputus/);
 assert.match(html,/data-action="close"/);
});

test('Admin report list excludes classes belonging to archived courses',()=>{
 const d=data();d.programs.push({id:'english',name:'Bahasa Inggris',active:0},{id:'old-math',name:'Matematika SD Terarah',active:0});d.school.classes.push({id:'english-class',course_id:'english',course_name:'Bahasa Inggris',name:'English Conversation Raka',status:'paused',kind:'private'},{id:'old-math-class',course_id:'old-math',course_name:'Matematika SD Terarah',name:'Grup Matematika Cendekia',status:'paused',kind:'group'});
 const page=portalFixture({data:d}),html=page.run('ops.meetingsPage()');assert.match(html,/Grup &lt;script&gt;unsafe&lt;\/script&gt;/);assert.doesNotMatch(html,/English Conversation Raka|Grup Matematika Cendekia|Matematika SD Terarah|Bahasa Inggris/);
});

test('Course and class screens escape names and show the class kind and one meeting rate',()=>{
 const page=portalFixture({data:data()}),html=page.run('ops.coursesPage()');
 assert.match(html,/Grup/);assert.match(html,/60.000/);assert.match(html,/&lt;script&gt;unsafe&lt;\/script&gt;/);assert.doesNotMatch(html,/<script>unsafe/);assert.match(html,/Buat kelas/);
});

test('Admin class list provides desktop rows, mobile cards, progress, and class actions',async()=>{
 const d=data();d.school.classes[0].meeting_total=4;d.school.classes[0].completed_meetings=2;
 const page=portalFixture({data:d});let html=page.run('ops.coursesPage()');
 assert.match(html,/data-slot="table"/);assert.match(html,/admin-class-card/);assert.match(html,/2\/4 pertemuan/);assert.match(html,/width:50%/);assert.match(html,/Sisa ≤50%/);
 assert.match(html,/name="classSearch"/);assert.match(html,/name="classStatus"/);assert.match(html,/data-action="op-class-meetings"/);assert.match(html,/data-action="op-class-form"/);
 await page.event('op-toggle-paused');html=page.run('ops.coursesPage()');assert.match(html,/aria-checked="true"/);
});

test('Student package cards retain multiple classes and renewal cycles for the same course',()=>{
 const d=data();d.user.role='student';d.school=null;d.enrollments=[{id:'old',program_id:'math',class_name:'Privat lama',class_kind:'private',total:4,completed:4,cycle:1,closed_at:'2026-12-01',status:'paused'},{id:'new',program_id:'math',class_name:'Privat lanjutan',class_kind:'private',total:8,completed:1,cycle:2,status:'active'},{id:'group',program_id:'math',class_name:'Grup sekolah',class_kind:'group',total:12,completed:2,cycle:1,status:'active'}];
 const page=portalFixture({data:d}),html=page.run('ops.pupilPackagesPage()');
 assert.equal((html.match(/ops-package-remaining/g)||[]).length,3);assert.match(html,/Riwayat paket/);assert.match(html,/Privat lanjutan/);assert.match(html,/Grup sekolah/);assert.match(html,/siklus 2/);assert.doesNotMatch(html,/fee_rate|Perpanjang paket/);
});

test('Student and teacher tuition screens provide no self-confirmation or online checkout controls',()=>{
 const d=exampleData();d.invoices[0].status='unpaid';d.payments.enabled=true;
 for(const role of ['student','teacher']){d.user.role=role;const page=portalFixture({data:d}),html=page.run('payments()');assert.match(html,/manual/);assert.doesNotMatch(html,/Bayar online|Konfirmasi manual|payment-form|checkout-dialog/);}
});

test('Operational navigation and compensation pages are staff-only in the interface',()=>{
 const d=data(),page=portalFixture({data:d});let items=page.run('navItems().map(item=>item[0])');assert.ok(items.includes('kursus'));assert.ok(items.includes('pertemuan'));assert.ok(items.includes('fee'));
 page.run("d.user.role='student'");items=page.run('navItems().map(item=>item[0])');assert.deepEqual(Array.from(items),['ringkasan','jadwal','laporan','tryout','perkembangan','profil']);
});


test('Admin receipts use the billed amount and escape names and payment references',async()=>{
 const d=data();d.school.invoices=[{id:'bill',number:'INV-QA',title:'Les <script>unsafe</script>',student_name:'Raka',class_name:'Grup A',period:'Desember',quantity:4,rate:75000,amount:300000,due:'2026-12-10',paid_on:'2026-12-03',method:'Transfer bank',reference:'<img src=x onerror=unsafe()>',status:'paid'}];
 const page=portalFixture({data:d});await page.run("ops.handleClick('op-invoice-file','bill')");const html=await page.downloads[0].blob.text();assert.match(html,/Rp300.000/);assert.match(html,/&lt;script&gt;/);assert.match(html,/&lt;img/);assert.doesNotMatch(html,/<script>|<img src=x/);
});

test('Payroll details open from the server response and lock payment controls after settlement',async()=>{
 const d=data(),details={batch:{id:'payroll-qa',teacher_name:'Tutor A',period_start:'2026-12-01',period_end:'2026-12-03',due:'2026-12-03',total:60000,status:'draft',revision:0},items:[{date:'2026-12-01',time:'08:00',class_name:'Grup A',kind:'group',fee_rate:60000}]};
 const page=portalFixture({data:d,fetch:async()=>new Response(JSON.stringify(details))});
 await page.event('op-payroll','payroll-qa');let html=page.nodes.get('#modal-root').innerHTML;
 assert.match(html,/Rekap fee Tutor A/);assert.match(html,/Rp60.000/);assert.match(html,/Catat pembayaran fee/);
 await page.event('op-payroll-pay-form','payroll-qa');html=page.nodes.get('#modal-root').innerHTML;
 assert.match(html,/Tanggal pembayaran fee/);assert.match(html,/Referensi \/ keterangan pembayaran \(opsional\)/);assert.doesNotMatch(html,/name="reference"[^>]*required/);
 details.batch.status='paid';details.batch.reference='QA-FEE';details.batch.paid_on='2026-12-03';
 await page.event('op-payroll','payroll-qa');html=page.nodes.get('#modal-root').innerHTML;
 assert.match(html,/Sudah dibayar/);assert.match(html,/QA-FEE/);assert.doesNotMatch(html,/Catat pembayaran fee|Batalkan draf/);
});

test('Payroll form lists only active teacher accounts',async()=>{
 const d=data();d.members=[{id:'admin-one',name:'Admin Abdiajar',role:'admin',active:1},{id:'teacher-one',name:'Siti Aminah',role:'teacher',active:1},{id:'teacher-old',name:'Guru Arsip',role:'teacher',active:0},{id:'student-one',name:'Raka Pratama',role:'student',active:1}];
 const page=portalFixture({data:d});await page.event('op-payroll-form');
 const html=page.nodes.get('#modal-root').innerHTML;
 assert.match(html,/<select name="teacherId"[^>]*><option value="teacher-one" selected>Siti Aminah<\/option><\/select>/);
 assert.doesNotMatch(html,/Admin Abdiajar|Guru Arsip|Raka Pratama/);
});

test('Admin fee page starts with teachers and keeps attendance and recaps under each teacher',async()=>{
 const d=data();d.members=[{id:'ahmad',name:'Ahmad Fauzi',role:'teacher',active:1},{id:'siti',name:'Siti Aminah',role:'teacher',active:1},{id:'admin',name:'Admin Abdiajar',role:'admin',active:1}];
 d.school.attendance=[{id:'attendance-a',teacher_id:'ahmad',teacher_name:'Ahmad Fauzi',class_name:'Kelas Ahmad',meeting_id:'meeting-a',date:'2026-12-01',time:'10:00',kind:'private',fee_rate:75000,status:'approved'},{id:'attendance-s',teacher_id:'siti',teacher_name:'Siti Aminah',class_name:'Kelas Siti',meeting_id:'meeting-s',date:'2026-12-02',time:'10:00',kind:'group',fee_rate:60000,status:'pending'},{id:'attendance-admin',teacher_id:'admin',teacher_name:'Admin Abdiajar',class_name:'Kelas Admin',meeting_id:'meeting-admin',date:'2026-12-03',time:'10:00',kind:'private',fee_rate:50000,status:'approved'}];
 d.school.batches=[{id:'batch-a',teacher_id:'ahmad',teacher_name:'Ahmad Fauzi',period_start:'2026-11-01',period_end:'2026-11-30',due:'2026-12-05',meetings:1,total:70000,status:'paid'}];
 const page=portalFixture({data:d,hash:'#fee'});let html=page.run('ops.feesPage()');
 assert.match(html,/Daftar pengajar/);assert.match(html,/Ahmad Fauzi/);assert.match(html,/Siti Aminah/);assert.doesNotMatch(html,/Admin Abdiajar|Kelas Ahmad|Kelas Siti|Rincian rekap|Tampilkan periode/);
 await page.event('op-fee-teacher','ahmad');html=page.run('ops.feesPage()');
 assert.match(html,/Kelas Ahmad|Riwayat rekap fee|Rp75.000|Rp70.000|Buat rekap fee/);assert.match(html,/Tampilkan periode/);assert.doesNotMatch(html,/Kelas Siti/);
 await page.event('op-payroll-form','ahmad');const form=page.nodes.get('#modal-root').innerHTML;
 assert.match(form,/name="teacherId" value="ahmad"/);assert.doesNotMatch(form,/<select name="teacherId"|Siti Aminah/);
 await page.event('op-fee-all');assert.match(page.run('ops.feesPage()'),/Daftar pengajar/);
});

test('Teacher fee page shows only that teacher without the admin list',()=>{
 const d=data();d.user={id:'siti',name:'Siti Aminah',role:'teacher'};d.members=[{id:'siti',name:'Siti Aminah',role:'teacher',active:1}];d.school.attendance=[{id:'own',teacher_id:'siti',class_name:'Kelas Saya',date:'2026-12-01',time:'10:00',kind:'private',fee_rate:60000,status:'approved'},{id:'other',teacher_id:'ahmad',class_name:'Kelas Lain',date:'2026-12-02',time:'10:00',kind:'group',fee_rate:75000,status:'approved'}];
 const html=portalFixture({data:d,hash:'#fee'}).run('ops.feesPage()');
 assert.match(html,/Fee mengajar saya|Kelas Saya/);assert.doesNotMatch(html,/Daftar pengajar|Kelas Lain|Buat rekap fee/);
});

test('Course settings and class details show saved meeting package options instead of a fixed eight sessions',async()=>{
 const d=data();d.programs[0].package_sizes=[4,6,8,12];d.school.classes[0].package_sizes=null;
 const page=portalFixture({data:d});let html=page.run('ops.coursesPage()');assert.match(html,/4 \/ 6 \/ 8 \/ 12 pertemuan atau Custom/);
 await page.event('op-course-form','math');html=page.nodes.get('#modal-root').innerHTML;
 assert.match(html,/name="packageSizes" value="4" checked/);assert.match(html,/name="packageSizes" value="6" checked/);assert.match(html,/name="customPackage"/);assert.doesNotMatch(html,/Pilihan tambahan|Custom selalu tersedia|Perubahan pilihan tidak/);
 await page.event('op-class-form','group');html=page.nodes.get('#modal-root').innerHTML;
 assert.match(html,/Jumlah tetap/);assert.doesNotMatch(html,/name="packageSource"/);
 await page.event('op-class','group');assert.match(page.nodes.get('#modal-root').innerHTML,/Jumlah pertemuan/);
});

test('Class participant registration follows the fixed class total without package choices',async()=>{
 const d=data();d.school.classes[0].meeting_total=6;d.students.push({id:'new-pupil',name:'Aisyah Putri',active:1});const page=portalFixture({data:d});await page.event('op-student-form','group');const html=page.nodes.get('#modal-root').innerHTML;
 assert.match(html,/name="total" value="6"/);assert.match(html,/Jumlah pertemuan mengikuti kelas: 6/);assert.doesNotMatch(html,/name="packageChoice"|name="packageSizes"/);
});

test('Admin can assign a backup with its own meeting fee; primary tutor cannot record or claim that meeting',async()=>{
 const d=data(),view={meeting:{id:'backup-meeting',class_id:'group',class_name:'Grup A',kind:'group',status:'scheduled',date:'2020-01-01',time:'10:00',duration:60,teacher_id:'backup',teacher_name:'Tutor Pengganti',class_teacher_id:'primary',scheduled_teacher_id:'primary',scheduled_teacher_name:'Tutor Utama',fee_rate:75000,substitution_note:'Pengajar utama berhalangan',revision:1},roster:[{id:'lesson',student_name:'Raka',attendance:'present',status:'scheduled',report_score:null}],attendance:null};
 d.members=[{id:'primary',name:'Tutor Utama',role:'teacher',active:1},{id:'backup',name:'Tutor Pengganti',role:'teacher',active:1}];
 const page=portalFixture({data:d,fetch:async()=>Response.json(view)});await page.event('op-meeting','backup-meeting');let html=page.nodes.get('#modal-root').innerHTML;
 assert.match(html,/Pengajar bertugas/);assert.match(html,/Tutor Pengganti/);assert.match(html,/Pengajar awal/);assert.doesNotMatch(html,/Kelola jadwal di Kelas|data-action="op-(attendance|lesson|claim-form|edit-meeting|cancel-meeting|assign-teacher-form)"/);
 await page.event('op-assign-teacher-form','backup-meeting');html=page.nodes.get('#modal-root').innerHTML;assert.match(html,/name="feeRate"[^>]*value="75000"/);assert.match(html,/value="backup" selected/);assert.match(html,/name="reason"/);
 page.run("d.user.role='teacher';d.user.id='primary'");await page.event('op-meeting','backup-meeting');html=page.nodes.get('#modal-root').innerHTML;
 assert.doesNotMatch(html,/data-action="op-attendance"|data-action="op-lesson"|data-action="op-claim-form"|data-action="op-assign-teacher-form"/);
 page.run("d.user.id='backup'");await page.event('op-meeting','backup-meeting');html=page.nodes.get('#modal-root').innerHTML;
 assert.match(html,/data-action="op-attendance"/);assert.doesNotMatch(html,/data-action="op-lesson"/);assert.match(html,/data-action="op-claim-form"/);assert.doesNotMatch(html,/data-action="op-assign-teacher-form"/);
});

test('Assigned meeting keeps the attendance list focused on pupils',async()=>{
 const d=data();d.user.role='teacher';d.user.id='tutor';d.school.classes=[];d.materials=[{id:'pecahan',title:'Pecahan jadi mudah',subject:'Matematika',type:'Ringkasan',mins:8,content:'Pecahan 1/2'}];const view={meeting:{id:'meeting',class_id:'group',course_id:'math',class_name:'Kelas Matematika',status:'scheduled',date:'2099-01-01',time:'10:00',duration:60,teacher_id:'tutor',teacher_name:'Tutor',fee_rate:50000},roster:[],attendance:null};
 const page=portalFixture({data:d,fetch:async()=>Response.json(view)});assert.equal(page.run('navItems().some(x=>x[0]==="materi")'),false);await page.event('op-meeting','meeting');const html=page.nodes.get('#modal-root').innerHTML;assert.match(html,/Absensi siswa/);assert.doesNotMatch(html,/Materi belajar|Pecahan jadi mudah|Batalkan pertemuan/);
});

test('Teacher roster uses edit pencil for recorded attendance and fill action for missing attendance',async()=>{
 const d=data();d.user.role='teacher';d.user.id='tutor';const view={meeting:{id:'meeting',class_id:'group',class_name:'Kelas IPA',status:'scheduled',date:'2020-01-01',time:'10:00',duration:60,teacher_id:'tutor',teacher_name:'Budi',fee_rate:100000},roster:[{id:'recorded',student_name:'Rara',attendance:'present',status:'scheduled',report_score:null},{id:'missing',student_name:'Lina',attendance:'unrecorded',status:'scheduled',report_score:null}],attendance:null};
 const page=portalFixture({data:d,fetch:async()=>Response.json(view)});await page.event('op-meeting','meeting');let html=page.nodes.get('#modal-root').innerHTML;
 assert.match(html,/aria-label="Edit absensi Rara"/);assert.match(html,/data-id="missing"[^>]*>Isi absen/);assert.match(html,/Kirim absen/);
 assert.doesNotMatch(html,/Materi belajar|Batalkan pertemuan|Tulis laporan/);
 await page.event('op-claim-form','meeting');html=page.nodes.get('#modal-root').innerHTML;assert.match(html,/Kirim absensi mengajar/);assert.match(html,/Pengajuan masuk pemeriksaan admin\./);assert.doesNotMatch(html,/Ajukan absensi mengajar|Ini satu fee per pertemuan/);
});

test('Class detail opens meeting management instead of adding individual meetings or packages',async()=>{
 const d=data();d.school.classes[0].meeting_total=6;const page=portalFixture({data:d});await page.event('op-class','group');const html=page.nodes.get('#modal-root').innerHTML;
 assert.match(html,/data-action="op-class-schedule"/);assert.doesNotMatch(html,/Tambah pertemuan|Tambah paket siswa|Paket dan sisa sesi siswa|Ubah paket/);
});

test('Teacher monitoring shows a single class list without a period selector',async()=>{
 const d=data();d.user.role='teacher';d.school.classes[0].teacher_id=d.user.id;d.school.meetings=[{id:'same-meeting',class_id:'group',class_name:'Grup A',teacher_id:d.user.id,date:'2026-11-30',time:'13:00',duration:60,participants:1,status:'scheduled'}];d.school.upcoming=[d.school.meetings[0]];
 const page=portalFixture({data:d,fetch:async()=>Response.json({meetings:d.school.meetings})});page.run('ops.meetingsPage()');await new Promise(resolve=>setImmediate(resolve));let html=page.run('ops.meetingsPage()');
 assert.doesNotMatch(html,/Pertemuan mendatang|Tampilkan periode/);
 page.context.classEvent={target:{name:'classId',value:'group',closest:()=>({dataset:{form:'op-attendance-class'}})}};page.run('ops.handleChange(classEvent)');html=page.run('ops.meetingsPage()');
 assert.match(html,/Semua pertemuan \(1\)/);assert.equal((html.match(/data-id="same-meeting"/g)||[]).length,1);assert.doesNotMatch(html,/Tampilkan periode|Riwayat pada periode|Pertemuan mendatang/);
});

test('Fee period button shows loading until the selected period is loaded',async()=>{
 const d=data();let finish;const response=new Promise(resolve=>{finish=resolve;});
 const page=portalFixture({data:d,hash:'#fee',fetch:async()=>response});
 const states=new Set(),button={textContent:'Tampilkan periode',isConnected:true,disabled:false,classList:{add:x=>states.add(x),remove:x=>states.delete(x)},setAttribute(name,value){this[name]=value;},removeAttribute(name){delete this[name];}};
 const form={dataset:{form:'op-period'},values:{from:'2026-10-01',to:'2026-10-31'},querySelector:selector=>selector==='button[type="submit"]'?button:null};
 page.context.FormData=class {constructor(f){return new Map(Object.entries(f.values));}};
 page.context.periodEvent={target:{closest:()=>form},preventDefault(){}};
 const pending=page.run('submitForm(periodEvent)');
 assert.equal(button.textContent,'Memuat periode…');assert.ok(states.has('ops-period-loading'));assert.equal(button['aria-busy'],'true');
 finish(Response.json(d));await pending;
 assert.equal(button.textContent,'Tampilkan periode');assert.equal(states.size,0);assert.equal(button['aria-busy'],undefined);
 assert.equal(page.run('ops.periodQuery()'),'&from=2026-10-01&to=2026-10-31');
});

test('Failed period loading restores the button and previous period',async()=>{
 const d=data(),page=portalFixture({data:d,hash:'#fee',fetch:async()=>{throw new Error('Koneksi terputus');}});
 const previous=page.run('ops.periodQuery()');
 const states=new Set(),button={textContent:'Tampilkan periode',isConnected:true,disabled:false,classList:{add:x=>states.add(x),remove:x=>states.delete(x)},setAttribute(name,value){this[name]=value;},removeAttribute(name){delete this[name];}};
 const form={dataset:{form:'op-period'},values:{from:'2026-09-01',to:'2026-09-30'},querySelector:selector=>selector==='button[type="submit"]'?button:null};
 page.context.FormData=class {constructor(f){return new Map(Object.entries(f.values));}};
 page.context.periodEvent={target:{closest:()=>form},preventDefault(){}};
 await page.run('submitForm(periodEvent)');
 assert.equal(button.textContent,'Tampilkan periode');assert.equal(states.size,0);assert.equal(button['aria-busy'],undefined);
 assert.equal(page.run('ops.periodQuery()'),previous);
});

test('Custom course package disables and clears presets, and re-enables them when deselected',()=>{
 const page=portalFixture({data:data()}),presets=[{checked:true,disabled:false},{checked:true,disabled:false},{checked:true,disabled:false}],box={hidden:true},input={disabled:true};
 const settings={querySelector:s=>s==='[data-package-setting-custom]'?box:input,querySelectorAll:()=>presets},form={querySelector:()=>settings};
 page.context.customEvent={target:{name:'customPackage',checked:true,closest:()=>form}};
 assert.equal(page.run('ops.handleChange(customEvent)'),true);assert.equal(box.hidden,false);assert.equal(input.disabled,false);assert.ok(presets.every(p=>!p.checked&&p.disabled));
 page.context.customEvent.target.checked=false;page.run('ops.handleChange(customEvent)');assert.equal(box.hidden,true);assert.equal(input.disabled,true);assert.ok(presets.every(p=>!p.disabled));
});

test('Custom package submission saves only its entered count and rejects invalid quantities',async()=>{
 const page=portalFixture({data:data()}),writes=[];page.context.captureWrite=async(...args)=>writes.push(args);page.run('ops.configureOperations({write:captureWrite})');
 const fields={customPackage:'yes',customPackageSize:'6',topics:'',name:'Matematika'};
 page.context.submission={kind:'op-course',id:'math',rev:0,v:n=>fields[n]||'',values:{getAll:()=>['4','8','12']}};
 await page.run('ops.submit(submission)');assert.deepEqual(Array.from(writes[0][1].packageSizes),[6]);
 for(const value of ['',0,201,2.5]){fields.customPackageSize=String(value);await assert.rejects(page.run('ops.submit(submission)'),/1–200/);}assert.equal(writes.length,1);
});

test('Class details emphasize actual student meeting totals and keep configuration copy out of the heading',async()=>{
 const d=data();d.school.packages[0].total=6;d.school.classes[0].meeting_total=6;d.school.classes[0].completed_meetings=2;const page=portalFixture({data:d});
 assert.match(page.run('ops.coursesPage()'),/Lihat kelas/);assert.doesNotMatch(page.run('ops.coursesPage()'),/Buka kelas/);
 await page.event('op-class','group');const html=page.nodes.get('#modal-root').innerHTML;
 assert.match(html,/ops-class-status/);assert.match(html,/Jumlah pertemuan/);assert.match(html,/<strong class="ops-package-total">2\/6 pertemuan<\/strong>/);assert.doesNotMatch(html,/Paket dan sisa sesi siswa/);
 assert.doesNotMatch(html,/Kursus → kelas → paket siswa → pertemuan → absensi|<span>Pilihan paket<\/span>/);
});


test('New classes can defer schedules and admin opens a meeting popup without attendance actions',async()=>{
 const d=data();d.school.classes[0].meeting_total=6;d.members=[{id:'tutor',name:'Ahmad Fauzi',role:'teacher',active:1}];const page=portalFixture({data:d,fetch:async()=>Response.json({meetings:[{id:'meeting',class_id:'group',class_name:'Grup A',date:'2099-01-01',time:'10:00',duration:60,participants:2,status:'scheduled'}]})});
 await page.event('op-class-form');let html=page.nodes.get('#modal-root').innerHTML;assert.match(html,/Siswa peserta kelas/);assert.match(html,/name="studentSearch"/);assert.match(html,/name="selectAllStudents"/);assert.doesNotMatch(html,/name="capacity"|Kapasitas grup/);assert.match(html,/name="scheduleNow"/);assert.match(html,/data-plan-schedule disabled hidden/);assert.equal((html.match(/class="ops-plan-row"/g)||[]).length,8);assert.match(html,/Buat kelas/);assert.match(html,/class="ops-fee-control"><span aria-hidden="true">Rp<\/span>/);
 await page.event('op-class-schedule','group');html=page.nodes.get('#modal-root').innerHTML;assert.equal((html.match(/data-action="op-plan-form"/g)||[]).length,5);assert.match(html,/Waktu belum ditentukan/);assert.match(html,/Edit jadwal/);assert.doesNotMatch(html,/Buka absensi|Buka absensi & laporan|data-action="op-meeting"/);
});

test('Class fee replaces the initial zero and formats thousands',async()=>{
 const d=data();d.members=[{id:'tutor',name:'Ahmad Fauzi',role:'teacher',active:1}];const page=portalFixture({data:d});
 await page.event('op-class-form','group');const html=page.nodes.get('#modal-root').innerHTML;
 assert.match(html,/name="feeRate"[^>]*value="60\.000"/);
 assert.equal(page.run(`(()=>{const input={name:'feeRate',value:'0',closest:()=>({}),select(){}};ops.handleFocusIn({target:input});if(input.value!=='')throw new Error('Initial zero was not cleared');input.value='0100000';ops.handleInput({target:input});ops.handleFocusOut({target:input});return input.value})()`),'100.000');
});

test('Admin class popup orders scheduled meetings by proximity to the current time',async()=>{
 const d=data();d.school.classes[0].meeting_total=3;const meetings=[{id:'later',class_id:'group',date:'2099-02-01',time:'10:00',duration:60,status:'scheduled'},{id:'sooner',class_id:'group',date:'2099-01-01',time:'10:00',duration:60,status:'scheduled'},{id:'middle',class_id:'group',date:'2099-01-15',time:'10:00',duration:60,status:'scheduled'}];
 const page=portalFixture({data:d,fetch:async()=>Response.json({meetings})});await page.event('op-class-schedule','group');const html=page.nodes.get('#modal-root').innerHTML;assert.ok(html.indexOf('1 Januari 2099')<html.indexOf('15 Januari 2099'));assert.ok(html.indexOf('15 Januari 2099')<html.indexOf('1 Februari 2099'));assert.doesNotMatch(html,/data-action="op-plan-form"|data-action="op-meeting"/);assert.match(html,/ops-class-meetings-detail/);assert.match(html,/Terdekat/);assert.match(html,/Ganti pengajar semua sesi mendatang/);assert.match(html,/data-slot="dropdown-menu"/);
});

test('Canceling admin schedule or teacher assignment returns to the class meeting popup',async()=>{
 const d=data(),meeting={id:'meeting',class_id:'group',class_name:'Grup A',date:'2099-01-01',time:'10:00',duration:60,status:'scheduled',teacher_id:'tutor',teacher_name:'Ahmad Fauzi',fee_rate:60000,revision:0},view={meeting,roster:[],attendance:null};d.school.classes[0].meeting_total=1;d.members=[{id:'tutor',name:'Ahmad Fauzi',role:'teacher',active:1}];
 const requests=[],page=portalFixture({data:d,fetch:async url=>{requests.push(url);return Response.json(url.includes('meeting-history')?{meetings:[meeting]}:view);}});await page.event('op-class-schedule','group');assert.equal(requests.length,1);
 await page.event('op-class-edit-meeting','meeting');let html=page.nodes.get('#modal-root').innerHTML;assert.match(html,/data-action="op-back-class-meetings" data-id="group"/);await page.event('op-back-class-meetings','group');html=page.nodes.get('#modal-root').innerHTML;assert.match(html,/Jadwal terdekat tampil lebih dulu/);
 await page.event('op-class-assignment','meeting');html=page.nodes.get('#modal-root').innerHTML;assert.match(html,/data-action="op-back-class-meetings" data-id="group"/);await page.event('op-back-class-meetings','group');html=page.nodes.get('#modal-root').innerHTML;assert.match(html,/Jadwal terdekat tampil lebih dulu/);
 assert.equal(requests.length,1,'Open, edit, assignment and cancel reuse one loaded meeting history.');
});


test('Class roster lets groups grow automatically while a full private class stays at one pupil',async()=>{
 const d=data();d.school.classes[0].kind='private';d.school.classes[0].capacity=1;const page=portalFixture({data:d});await page.event('op-class','group');let html=page.nodes.get('#modal-root').innerHTML;
 assert.match(html,/List siswa/);assert.match(html,/<ul class="ops-student-list ops-class-roster"/);assert.match(html,/ops-class-roster-row[^>]*>.*Raka/);assert.doesNotMatch(html,/data-action="op-student-form"|Siswa kelas/);
 page.run("d.school.classes[0].kind='group'");await page.event('op-class','group');html=page.nodes.get('#modal-root').innerHTML;assert.match(html,/data-action="op-student-form"/);
});

test('Class detail shows progress, student avatar and contextual actions',async()=>{
 const d=data();d.school.classes[0].meeting_total=4;d.school.classes[0].completed_meetings=1;
 const page=portalFixture({data:d});await page.event('op-class','group');const html=page.nodes.get('#modal-root').innerHTML;
 assert.match(html,/ops-class-detail/);assert.match(html,/1\/4 pertemuan/);assert.match(html,/width:25%/);assert.match(html,/3 pertemuan tersisa/);
 assert.match(html,/ops-class-avatar/);assert.match(html,/data-action="op-roster-student"/);assert.match(html,/data-action="op-roster-move-form"/);assert.match(html,/data-action="op-roster-remove-form"/);
});


test('Admin navigation uses concise names and hides the courses tab while teacher labels stay unchanged',async()=>{
 const d=data(),page=portalFixture({data:d});const nav=page.run('navItems()');
 assert.deepEqual(Array.from(nav,x=>x[1]),['Beranda','Kelas','Laporan Absensi','Fee Pengajar','Pembayaran Siswa','Tryout','Akses Akun']);
 assert.match(page.run('tryouts()'),/data-action="tryout-form"/);
 let html=page.run('ops.coursesPage()');assert.doesNotMatch(html,/data-action="op-catalog-view"/);assert.match(html,/Buat kelas/);
 await page.event('op-class-form');html=page.nodes.get('#modal-root').innerHTML;assert.match(html,/Tambah kursus baru/);assert.match(html,/name="newCourseName"/);
 page.run("d.user.role='teacher';d.school.classes[0].teacher_id=d.user.id");const teacher=page.run('navItems()');assert.deepEqual(Array.from(teacher.slice(0,4),x=>x[1]),['Beranda','Kelas','Absensi','Fee Saya']);assert.equal(teacher.some(x=>['murid','laporan','jadwal','absensi'].includes(x[0])),false);
 const mobile=page.run('mobileNavigation()');assert.ok(mobile.indexOf('Beranda')<mobile.indexOf('Absensi'));assert.ok(mobile.indexOf('Absensi')<mobile.indexOf('Fee Saya'));assert.doesNotMatch(mobile,/Siswa Saya|>Kelas<|>Menu</);assert.match(mobile,/teacher-bottom-nav/);
 html=page.run('ops.coursesPage()');assert.match(html,/class="page-title"|>Kelas</);assert.doesNotMatch(html,/Kursus &amp; kelas|data-action="op-catalog-view"|>Kursus<\/button>/);assert.match(html,/Lihat kelas/);
});

test('Inline course creation selects the saved course without replacing or submitting the class draft',async()=>{
 const page=portalFixture({data:data()}),requests=[],input={value:'Fisika'},select={value:'math',insertAdjacentHTML(_where,html){this.optionsHtml=html;}},details={open:true};
 page.context.inlineForm={querySelector:s=>s==='[name="newCourseName"]'?input:s==='[name="courseId"]'?select:details};
 page.context.inlineApi=async(path,options)=>{requests.push({path,options});return {id:'new-course'};};let refreshOptions;
 page.context.inlineRefresh=async(_id,options)=>{refreshOptions=options;};
 page.run('ops.configureOperations({isAdmin:()=>true,classFormElement:()=>inlineForm,api:inlineApi,refresh:inlineRefresh,toast:()=>{},esc:s=>String(s)})');
 await page.run("ops.handleClick('op-inline-course','')");assert.equal(requests[0].path,'courses');assert.equal(requests[0].options.body.name,'Fisika');assert.equal(select.value,'new-course');assert.match(select.optionsHtml,/Fisika/);assert.equal(details.open,false);assert.equal(refreshOptions.paint,false);
});

test('Payment recap lists students and opens only their own invoices',async()=>{
 const d=data();d.students=[{id:'raka',name:'Raka Pratama',active:1},{id:'aisyah',name:'Aisyah Putri',active:1}];d.school.invoices=[{id:'bill-raka',student_id:'raka',student_name:'Raka Pratama',title:'Les Raka',number:'INV-R',class_name:'Privat Raka',amount:320000,status:'unpaid',due:'2099-01-01'},{id:'bill-aisyah',student_id:'aisyah',student_name:'Aisyah Putri',title:'Les Aisyah',number:'INV-A',class_name:'Grup Aisyah',amount:400000,status:'paid',due:'2099-01-01'}];
 const page=portalFixture({data:d,hash:'#pembayaran'});page.run('render()');let html=page.nodes.get('#app').innerHTML;assert.match(html,/Rekap pembayaran siswa/);assert.match(html,/Raka Pratama/);assert.match(html,/Aisyah Putri/);assert.match(html,/Rp320.000/);assert.match(html,/Rp400.000/);assert.match(html,/Unduh rekap pembayaran/);assert.doesNotMatch(html,/Tambah siswa|data-action="invoice-form"/);
 await page.event('op-student-invoices','raka');html=page.nodes.get('#modal-root').innerHTML;assert.match(html,/Privat Raka/);assert.doesNotMatch(html,/Les Aisyah/);
 page.run("d.user.role='teacher'");assert.equal(page.run("navItems().some(x=>x[0]==='pembayaran')"),false);page.run('render()');assert.equal(page.location.hash,'#ringkasan');
});

test('Admin class invoice form asks for one total and allows unlimited installments',()=>{
 const d=data();const page=portalFixture({data:d});page.run("invoiceForm('student-raka')");const html=page.nodes.get('#modal-root').innerHTML;assert.match(html,/Total biaya kelas/);assert.match(html,/name="totalAmount"/);assert.match(html,/cicilan berapa kali pun/);assert.doesNotMatch(html,/Tarif per pertemuan siswa|Jumlah sesi dalam tagihan/);
});
