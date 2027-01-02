import {test} from 'node:test';
import assert from 'node:assert/strict';
import {portalFixture,exampleData,exampleResult} from './portal-fixture.mjs';
import {authView} from '../public/auth-ui.js';

test('Student schedule shows meetings without schedule requests',()=>{
 const page=portalFixture({data:exampleData(),hash:'#jadwal'});
 const html=page.run('schedules()');
 assert.doesNotMatch(html,/Ajukan jadwal|Pengajuan|data-action="schedule-form"/);
 page.run('scheduleForm()');
 assert.equal(page.nodes.get('#modal-root')?.innerHTML||'','');
 page.run("d.user.role='teacher'");
 assert.match(page.run('schedules()'),/Tambah jadwal/);
});

test('Student daily reports use a simple personal heading without period recap',()=>{
 const page=portalFixture({data:exampleData(),hash:'#laporan'});
 const html=page.run('reportsPage()');
 assert.match(html,/Laporan Harian/);
 assert.match(html,/Catatan belajar saya/);
 assert.doesNotMatch(html,/Rekap perkembangan per periode|Laporan harian pengajar|data-action="reports"/);
 page.run("d.user.role='teacher'");
 assert.match(page.run('reportsPage()'),/Rekap perkembangan per periode/);
});

test('Student reports show attendance notes and progress lists attendance with each tryout',()=>{
 const data=exampleData();data.sessions[1].attendance='present';data.sessions[1].attendance_note='Datang tepat waktu';data.sessions[1].teaching_note='Latihan konsep pecahan';
 data.tryouts=[{id:'t-1',title:'Tryout IPA'},{id:'t-2',title:'Tryout Matematika'}];
 data.results=[{id:'r-1',type:'tryout:t-1',score:80,submitted:Date.parse('2026-12-01T08:00:00Z')},{id:'r-2',type:'tryout:t-2',score:90,submitted:Date.parse('2026-12-02T08:00:00Z')}];
 const page=portalFixture({data,hash:'#laporan'}),report=page.run('reportsPage()'),progress=page.run('progress()');
 assert.match(report,/Latihan konsep pecahan/);assert.match(report,/Datang tepat waktu/);
 assert.match(progress,/Hadir \/ terlambat/);assert.match(progress,/Tryout IPA/);assert.match(progress,/Tryout Matematika/);
 assert.match(progress,/Nilai 80 \/ 100/);assert.match(progress,/Nilai 90 \/ 100/);
 assert.doesNotMatch(progress,/Matematika<\/button>|Jurnal dari pengajar|Perkembangan nilai/);
});

test('ID login form sends the ID field and preserves password whitespace',async()=>{
 const html=authView();assert.match(html,/name="loginId" type="text" autocomplete="username"/);assert.doesNotMatch(html,/name="email"|type="email"/);
 const data=exampleData(),requests=[],password='  Password yang tidak di-trim!  ';
 const page=portalFixture({fetch:async(url,options)=>{requests.push({url,body:options?.body?JSON.parse(options.body):null});return Response.json(url==='/api/auth/login'?{user:data.user}:data);}});
 page.context.FormData=class {constructor(form){return new Map(Object.entries(form.values));}};
 page.context.loginEvent={target:{closest:()=>({dataset:{form:'auth-login'},values:{loginId:'  Siswa.001  ',password},querySelector:()=>null})},preventDefault(){}};
 await page.run('submitForm(loginEvent)');assert.deepEqual(requests.find(r=>r.url==='/api/auth/login').body,{loginId:'Siswa.001',password});
});

test('Queued dialog focus stays safe when logout removes the modal before the next frame',async()=>{
 const page=portalFixture({data:exampleData()}),frames=[];let focuses=0,dialog={querySelectorAll:()=>[],focus:()=>focuses++};
 const query=page.context.document.querySelector;page.context.document.querySelector=selector=>selector==='.modal'?dialog:query(selector);
 page.context.requestAnimationFrame=callback=>frames.push(callback);
 await page.event('profile');frames.shift()();assert.equal(focuses,1);
 await page.event('profile');page.run('showAuth()');dialog=null;
 assert.doesNotThrow(()=>frames.shift()());assert.equal(focuses,1);
});

test('Every role shows the Abdiajar logo and staff pupil selection stays in page content',()=>{
 const data=exampleData();data.selected.name='<script>Raka</script>';
 const page=portalFixture({data,hash:'#jadwal'});
 for(const role of ['student','admin','teacher']){
  page.run(`d.user.role=${JSON.stringify(role)}`);
  assert.match(page.run('studentContext()'),/topbar-brand.*logo-original\.png/);
  assert.doesNotMatch(page.run('studentContext()'),/student-select|Seluruh kelas & siswa/);
  if(role==='student')assert.equal(page.run('studentPicker()'),'');
  else assert.match(page.run('studentPicker()'),/id="student-select"/);
 }
});

test('Perkembangan pengajar menampilkan absensi dan hasil tiap tryout tanpa nilai gabungan',()=>{
 const data=exampleData();data.user.role='teacher';
 const page=portalFixture({data,hash:'#perkembangan'});
 page.run(`teacherProgressData={classes:[{id:'kelas-1',name:'IPA SD',kind:'group',status:'active'}],students:[{class_id:'kelas-1',student_id:'s-1',student_name:'Adam'}],attendance:[{class_id:'kelas-1',student_id:'s-1',attendance:'present',total:2},{class_id:'kelas-1',student_id:'s-1',attendance:'sick',total:1}],tryouts:[{id:'t-1',class_id:'kelas-1',title:'Tryout Pecahan'},{id:'t-2',class_id:'kelas-1',title:'Tryout Geometri'}],results:[{tryout_id:'t-1',student_name:'Adam',score:80,submitted:Date.parse('2026-12-01T08:00:00Z')},{tryout_id:'t-2',student_name:'Adam',score:60,submitted:Date.parse('2026-12-15T08:00:00Z')}]}`);
 const html=page.run('progress()');
 assert.match(html,/Tryout Pecahan/);assert.match(html,/Tryout Geometri/);
 assert.match(html,/Nilai 80 \/ 100/);assert.match(html,/Nilai 60 \/ 100/);
 assert.match(html,/2 hadir\/terlambat · 1 izin\/sakit\/tidak hadir/);
 assert.doesNotMatch(html,/Perkembangan nilai|Progres pertemuan|Jurnal dari pengajar|Matematika<\/button>/);
 assert.equal(page.run('studentPicker()'),'');
});

test('Account access list filters admin, teacher and student roles',async()=>{
 const data=exampleData();data.user.role='admin';data.members=[{id:'admin',name:'Admin Abdiajar',loginId:'admin',role:'admin',active:1,connected:1},{id:'teacher',name:'Siti Aminah',loginId:'siti',role:'teacher',active:1,connected:1},{id:'student',name:'Raka Pratama',loginId:'raka',role:'student',active:1,connected:1}];
 const page=portalFixture({data,hash:'#akses'});
 for(const [role,name,other] of [['Admin','Admin Abdiajar','Siti Aminah'],['Pengajar','Siti Aminah','Raka Pratama'],['Siswa','Raka Pratama','Admin Abdiajar']]){
  page.context.filterEvent={target:{closest:selector=>selector==='[data-action]'?{dataset:{action:'filter',filter:'accounts',id:role}}:null},preventDefault(){}};
  await page.run('click(filterEvent)');const html=page.run('members()');
  assert.match(html,new RegExp(name));assert.doesNotMatch(html,new RegExp(other));assert.match(html,new RegExp(`data-filter="accounts" data-id="${role}" aria-pressed="true"`));
 }
});

test('Admin changes passwords directly from account access while activation remains optional for new accounts',()=>{
 const data=exampleData();data.user={id:'admin',name:'Admin Abdiajar',role:'admin'};
 data.members=[{id:'admin',name:'Admin Abdiajar',loginId:'admin',role:'admin',active:1,connected:1},{id:'teacher',name:'Ahmad Fauzi',loginId:'ahmad.fauzi',role:'teacher',active:1,connected:1},{id:'student',name:'Raka Pratama',loginId:'raka',role:'student',active:1,connected:0}];
 const page=portalFixture({data,hash:'#akses'}),html=page.run('members()');
 for(const id of ['admin','teacher','student'])assert.match(html,new RegExp(`data-action="admin-password-form" data-id="${id}"`));
 assert.doesNotMatch(html,/Reset password|Buat tautan aktivasi|data-action=\"account-link\"/);
 page.run("adminPasswordForm('teacher')");const dialog=page.nodes.get('#modal-root').innerHTML;
 assert.match(dialog,/Ahmad Fauzi/);assert.match(dialog,/data-form="admin-password"/);assert.match(dialog,/Password baru/);assert.doesNotMatch(dialog,/Password admin Anda/);
});

test('Admin account list confirms deletion and never offers deleting the current account',async()=>{
 const data=exampleData();data.user={id:'admin',name:'Admin Abdiajar',role:'admin'};data.members=[{id:'admin',name:'Admin Abdiajar',loginId:'admin',role:'admin',active:1,connected:1},{id:'teacher',name:'Siti Aminah',loginId:'siti',role:'teacher',active:1,connected:1}];
 const requests=[],page=portalFixture({data,hash:'#akses',fetch:async(url,options)=>{requests.push({url,method:options?.method});return Response.json(options?.method==='DELETE'?{ok:true}:{...data,members:data.members.filter(m=>m.id!=='teacher')});}});
 const html=page.run('members()');assert.match(html,/data-action="member-delete" data-id="teacher"/);assert.doesNotMatch(html,/data-action="member-delete" data-id="admin"/);
 await page.event('member-delete','teacher');const dialog=page.nodes.get('#modal-root').innerHTML;
 assert.match(dialog,/Hapus akun\?/);assert.match(dialog,/Siti Aminah/);assert.match(dialog,/Riwayat belajar, absensi, dan pembayaran tetap tersimpan/);assert.equal(requests.length,0);
 await page.event('member-delete-confirm','teacher');assert.ok(requests.some(r=>r.url==='/api/members/teacher'&&r.method==='DELETE'));
});

test('Student login loads its own profile regardless of old query or cached pupil choices',async()=>{
 const data=exampleData(),requests=[];const page=portalFixture({fetch:async url=>{requests.push(url);return Response.json(data);}});
 page.location.search='?student=somebody-else';page.context.sessionStorage.getItem=()=>JSON.stringify({user:data.user.id,student:'old-other-pupil'});
 await page.run('loadAccount()');assert.deepEqual(requests,['/api/bootstrap']);assert.equal(page.run('selectedId'),data.selected.id);assert.doesNotMatch(page.nodes.get('#app').innerHTML,/id="student-select"/);
});

test('Admin links still select an authorized pupil after the initial account lookup',async()=>{
 const data=exampleData();data.user.role='admin';const sibling={id:'sibling',name:'Adik Raka',active:1};data.students.push(sibling);const requests=[];
 const page=portalFixture({fetch:async url=>{requests.push(url);return Response.json({...data,selected:url.includes('?student=sibling')?sibling:data.selected});}});page.location.search='?student=sibling';await page.run('loadAccount()');
 assert.deepEqual(requests,['/api/bootstrap','/api/bootstrap?student=sibling']);assert.equal(page.run('selectedId'),'sibling');
});

test('Account and pupil forms expose only admin, teacher and student access',async()=>{
 const data=exampleData();data.user.role='admin';const page=portalFixture({data});
 const query=page.context.document.querySelector;page.context.document.querySelector=selector=>selector==='.modal'?{querySelectorAll:()=>[],focus(){}}:query(selector);
 assert.doesNotMatch(authView(),/Orang tua/);
 page.run('memberForm()');let html=page.nodes.get('#modal-root').innerHTML;
 for(const role of ['admin','teacher','student'])assert.match(html,new RegExp('value="'+role+'"'));
 assert.doesNotMatch(html,/value="parent"|orang tua/i);
 page.run('studentForm()');html=page.nodes.get('#modal-root').innerHTML;
 assert.match(html,/name="loginId"/);assert.match(html,/name="phone"/);assert.doesNotMatch(html,/name="studentEmail"/);assert.doesNotMatch(html,/parentEmail|orang tua/i);
});

test('Sidebar navigation changes the route explicitly before an inert mobile menu can cancel anchor activation',async()=>{const page=portalFixture({data:exampleData()});page.context.navEvent={target:{closest:selector=>selector==='.nav a,.mobile-bottom-nav a,.logo,.topbar-brand'?{hash:'#profil'}:null},preventDefault(){this.prevented=true;}};await page.run('click(navEvent)');assert.equal(page.context.navEvent.prevented,true);assert.equal(page.location.hash,'#profil');});

test('Modified navigation clicks retain the browser open-in-new-tab behavior',async()=>{const page=portalFixture({data:exampleData()});page.context.navEvent={ctrlKey:true,target:{closest:selector=>selector==='.nav a,.mobile-bottom-nav a,.logo,.topbar-brand'?{hash:'#pembayaran'}:null},preventDefault(){this.prevented=true;}};await page.run('click(navEvent)');assert.notEqual(page.context.navEvent.prevented,true);assert.equal(page.location.hash,'#ringkasan');});

test('Selected tryout results survive reload and legacy result URLs gain a durable identifier',async()=>{const data=exampleData(),result=exampleResult(),requests=[];const page=portalFixture({hash:'#hasil',fetch:async url=>{requests.push(url);return Response.json(url.startsWith('/api/bootstrap')?data:{result});}});await page.run('loadAccount()');assert.equal(page.location.hash,'#hasil/result-1');assert.match(page.nodes.get('#app').innerHTML,/Usahamu sudah satu langkah lebih jauh/);assert.match(page.nodes.get('#app').innerHTML,/½ \+ ½ = 1/);assert.ok(requests.includes('/api/results/result-1'));});

test('Direct result links select the authorized pupil even when another pupil is the account default',async()=>{const data=exampleData(),result=exampleResult();data.user.role='admin';data.selected={id:'another-pupil',name:'Murid lain',active:1};data.students.unshift(data.selected);const requests=[];const page=portalFixture({hash:'#hasil/result-1',fetch:async url=>{requests.push(url);if(url.startsWith('/api/results/'))return Response.json({result});const selected=url.includes('?student=student-raka')?data.students.find(s=>s.id==='student-raka'):data.selected;return Response.json({...data,selected});}});await page.run('loadAccount()');assert.ok(requests.includes('/api/bootstrap?student=student-raka'));assert.equal(page.run('selectedId'),'student-raka');assert.equal(page.run('result.id'),'result-1');assert.match(page.nodes.get('#app').innerHTML,/Raka Demo/);});

test('Denied result links show no cached result or answer key',async()=>{const data=exampleData(),page=portalFixture({data,hash:'#hasil/private-result',fetch:async()=>Response.json({error:'Anda tidak memiliki akses.',code:'forbidden'},{status:403})});await page.run('navigate()');assert.equal(page.run('result'),null);assert.doesNotMatch(page.nodes.get('#app').innerHTML,/½ \+ ½ = 1|Jawaban benar:/);assert.equal(page.nodes.get('#toast').textContent,'Anda tidak memiliki akses.');});

test('Invoice and receipt export escape HTML and retain authoritative amounts',async()=>{const data=exampleData();data.invoices[0].title='<script>alert(1)</script>';const page=portalFixture({data});page.run('invoiceDownload("invoice-1")');let text=await page.downloads[0].blob.text();assert.equal(page.downloads[0].name,'INV-DEMO-1-kuitansi.html');assert.match(text,/KUITANSI PEMBAYARAN/);assert.match(text,/Rp150.000/);assert.match(text,/&lt;script&gt;alert\(1\)&lt;\/script&gt;/);assert.doesNotMatch(text,/<script>alert\(1\)<\/script>/);page.run('d.invoices[0].status="unpaid"; invoiceDownload("invoice-1")');text=await page.downloads[1].blob.text();assert.equal(page.downloads[1].name,'INV-DEMO-1.html');assert.match(text,/bukan bukti pembayaran/);});

test('CSV export neutralizes spreadsheet formulas and includes paid and remaining balances',async()=>{const data=exampleData();data.selected.name='=HYPERLINK("https://example.invalid")';data.invoices[0].paid_amount=50000;const page=portalFixture({data});page.run('invoiceCSV()');const csv=await page.downloads[0].blob.text();assert.match(csv,/"'=HYPERLINK\(""https:\/\/example.invalid""\)"/);assert.match(csv,/"150000","50000","100000"/);});

test('Calendar export contains scheduled sessions in UTC and escapes multiline details',async()=>{const page=portalFixture({data:exampleData()});page.run('calendarDownload()');const ics=await page.downloads[0].blob.text();assert.equal(page.downloads[0].name,'jadwal-abdiajar.ics');assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n'));assert.equal((ics.match(/BEGIN:VEVENT/g)||[]).length,1);assert.match(ics,/DTSTART:20261204T040000Z/);assert.match(ics,/DTEND:20261204T050000Z/);assert.match(ics,/Pecahan\\, persen\\; latihan\\nberikutnya/);assert.doesNotMatch(ics,/session-done/);});

test('Material and result downloads contain readable Unicode and review answers',async()=>{const page=portalFixture({data:exampleData(),result:exampleResult()});await page.event('material-download','pecahan');await page.event('result-download');assert.equal(page.downloads.length,2);assert.match(await page.downloads[0].blob.text(),/½ \+ ½ = 1/);const report=await page.downloads[1].blob.text();assert.match(report,/Nilai: 100\/100/);assert.match(report,/Jawaban benar: 1/);assert.match(report,/Pembahasan: ½ \+ ½ = 1/);});

test('Attendance and daily reports escape family content and export safe readable records',async()=>{
 const data=exampleData();data.selected.name='<script>unsafe()</script>';Object.assign(data.sessions[0],{status:'done',attendance:'late',attendance_note:'=HYPERLINK("https://example.invalid")',report_topic:'<img src=x onerror=unsafe()>',report_progress:'Pecahan sudah dipahami.',report_homework:'Latihan 1–5',report_next:'Soal cerita',report_at:'2026-11-30T09:00:00Z',journal:'Materi: Pecahan\nPerkembangan: baik.'});
 const page=portalFixture({data});assert.doesNotMatch(page.run('attendancePage()'),/<script>unsafe/);const html=page.run('reportsPage()');assert.match(html,/&lt;img/);assert.doesNotMatch(html,/<img src=x/);assert.doesNotMatch(html,/data-action="journal-form"/);
 page.run('attendanceCSV()');assert.match(await page.downloads[0].blob.text(),/"'=HYPERLINK/);assert.match(await page.downloads[0].blob.text(),/Terlambat/);
 page.run('reportDownload("session-1")');assert.match(await page.downloads[1].blob.text(),/LAPORAN HARIAN ABDIAJAR/);assert.match(await page.downloads[1].blob.text(),/Materi: Pecahan/);
});

test('Package billing defaults to remaining sessions and includes neither paid nor voided sessions twice',()=>{
 const data=exampleData();data.enrollments=[{id:'enrollment-1',total:8}];data.invoices=[{enrollment_id:'enrollment-1',quantity:2,status:'paid'},{enrollment_id:'enrollment-1',quantity:3,status:'unpaid'},{enrollment_id:'enrollment-1',quantity:2,status:'void'}];const page=portalFixture({data});assert.equal(page.run('remainingPackage(d.enrollments[0])'),3);
});

test('Admin chooses a student before setting one class total',()=>{
 const d=exampleData();d.user.role='admin';d.enrollments=[];d.students.push({id:'other-student',name:'Siswa Lain',active:1});d.school={packages:[{id:'other-package',student_id:'other-student',program_id:'math',class_name:'Grup Matematika',student_name:'Siswa Lain',student_active:1,total:8,status:'active'}],invoices:[]};
 const page=portalFixture({data:d});page.run("invoiceForm('other-student')");const html=page.nodes.get('#modal-root').innerHTML;
 assert.match(html,/Siswa Lain/);assert.match(html,/Grup Matematika/);assert.match(html,/Total biaya kelas/);assert.doesNotMatch(html,/Siswa dan paket yang ditagihkan|Jumlah sesi dalam tagihan/);
});

test('A removed saved pupil selection recovers to the current permitted workspace',async()=>{
 const d=exampleData(),urls=[],page=portalFixture({data:d,fetch:async url=>{urls.push(url);return url.includes('student=deleted')?Response.json({error:'Murid tidak tersedia',code:'forbidden'},{status:403}):Response.json(d);}});
 await page.run("refresh('deleted')");assert.equal(urls.length,2);assert.equal(urls[1],'/api/bootstrap');assert.equal(page.run('selectedId'),d.selected.id);
});


test('Mobile navigation follows role permissions and highlights the selected page',()=>{
 const data=exampleData(),page=portalFixture({data,hash:'#profil'});let html=page.run('mobileNavigation()');
 assert.match(html,/aria-label="Navigasi cepat"/);assert.match(html,/href="#jadwal"/);assert.match(html,/href="#tryout"/);assert.doesNotMatch(html,/href="#akses"|href="#pengaturan"|href="#murid"/);
 assert.match(html,/href="#profil" class="active" aria-current="page"/);
 page.run("d.user.role='teacher'");html=page.run('mobileNavigation()');assert.match(html,/href="#ringkasan"/);assert.match(html,/href="#pertemuan"/);assert.match(html,/href="#fee"/);assert.doesNotMatch(html,/href="#kursus"|href="#laporan"|href="#murid"|data-action="menu"/);
 page.run("d.user.role='admin'");html=page.run('mobileNavigation()');
 for(const route of ['ringkasan','pertemuan','fee','pembayaran'])assert.match(html,new RegExp(`href="#${route}"`));
 assert.match(html,/admin-bottom-nav/);assert.match(html,/Pembayaran Siswa/);
 assert.doesNotMatch(html,/href="#kursus"|data-action="menu"/);
});

test('Teacher student list shows learning progress and published reports',()=>{
 const d=exampleData();d.user.role='teacher';d.school={packages:[{student_id:'student-raka',class_name:'Matematika',total:6,completed:2}]};d.sessions=[{id:'lesson',date:'2026-11-20',time:'11:00',status:'done',program_id:'math',report_at:'2026-11-20T12:00:00Z',report_topic:'Pecahan',report_progress:'Sudah memahami pecahan',report_score:85}];
 const page=portalFixture({data:d,hash:'#murid'}),html=page.run('students()');assert.match(html,/Siswa Saya/);assert.match(html,/2\/6 pertemuan/);assert.match(html,/Laporan belajar terbit/);assert.match(html,/Sudah memahami pecahan/);assert.match(html,/data-action="student-progress"/);
});


test('A successful login resets the scroll position left by the mobile login form',async()=>{
 const data=exampleData(),page=portalFixture({fetch:async()=>Response.json(data)}),positions=[];
 page.context.window.scrollTo=(...position)=>positions.push(position);
 await page.run('loadAccount()');assert.deepEqual(positions,[[0,0]]);
});


test('A failed activation request offers retry after saving a student, without creating another profile',async()=>{
 const data=exampleData();data.user.role='admin';const calls=[];const page=portalFixture({data,fetch:async(url)=>{calls.push(String(url));return Response.json({error:'Coba kembali.'},{status:503});}});
 await page.run("studentActivation('new-member')");const html=page.nodes.get('#modal-root').innerHTML;assert.match(html,/Siswa sudah tersimpan/);assert.match(html,/Buat ulang tautan aktivasi/);assert.match(html,/data-action="student-activation"/);assert.equal(calls.length,1);assert.match(calls[0],/auth\/issue-link/);
});

test('Activation WhatsApp link uses the account phone and preserves the complete activation URL in its draft',()=>{
 const page=portalFixture({data:exampleData()}),link={phone:'0812 3456 7890',name:'Nadia Rahma',loginId:'nadia.rahma',activationUrl:'https://abdiajar.test/admin#aktifkan=example-token',expiresAt:Date.now()+86400000,purpose:'activate'};page.context.whatsAppLink=link;
 let url=new URL(page.run('activationWhatsAppUrl(whatsAppLink)'));assert.equal(url.origin,'https://wa.me');assert.equal(url.pathname,'/6281234567890');const message=url.searchParams.get('text');assert.match(message,/Nadia Rahma/);assert.match(message,/ID login: nadia.rahma/);assert.ok(message.includes(link.activationUrl));assert.match(message,/24 jam/);
 for(const phone of ['+62 812-3456-7890','6281234567890','81234567890']){page.context.whatsAppLink.phone=phone;url=new URL(page.run('activationWhatsAppUrl(whatsAppLink)'));assert.equal(url.pathname,'/6281234567890');}
 page.run('activationLinkModal(whatsAppLink)');const html=page.nodes.get('#modal-root').innerHTML;assert.match(html,/Kirim via WhatsApp/);assert.match(html,/target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer"/);assert.match(html,/Salin tautan/);assert.match(html,/Unduh tautan/);
});

test('Missing or invalid WhatsApp numbers disable sending while keeping activation copy available',()=>{
 const page=portalFixture({data:exampleData()});for(const phone of ['',null,'abc','123']){page.context.whatsAppLink={phone,name:'Nadia',loginId:'nadia',activationUrl:'https://abdiajar.test/admin#aktifkan=example',expiresAt:Date.now()+86400000};assert.equal(page.run('activationWhatsAppUrl(whatsAppLink)'),null);page.run('activationLinkModal(whatsAppLink)');const html=page.nodes.get('#modal-root').innerHTML;assert.match(html,/disabled>Kirim via WhatsApp/);assert.doesNotMatch(html,/href="https:\/\/wa.me/);assert.match(html,/Salin tautan/);}
});

test('Student list and profile use direct password management without activation links',()=>{
 const data=exampleData();data.user.role='admin';data.students[0].student_email='member:nadia';data.members=[{id:'nadia',accountKey:'member:nadia',name:'Nadia Rahma',loginId:'nadia.rahma',role:'student',active:1,connected:true,phone:'081234567890'}];
 const page=portalFixture({data}),list=page.run('students()');assert.doesNotMatch(list,/Kirim reset|Kirim aktivasi|student-whatsapp/);
 page.run('studentModal(d.students[0].id)');assert.doesNotMatch(page.nodes.get('#modal-root').innerHTML,/student-whatsapp/);
 page.run("d.user.role='teacher'");assert.doesNotMatch(page.run('students()'),/student-whatsapp/);
});

test('Teacher tryout editor uses question cards with passages, images and answer types',()=>{
 const data=exampleData();data.user.role='teacher';data.school={classes:[{id:'class-1',name:'IPA SD',status:'active'}]};
 const page=portalFixture({data});page.run('tryoutForm()');
 assert.equal(page.location.hash,'#tryout-buat');
 let html=page.run('tryoutEditorPage()');assert.match(html,/Pengaturan tryout/);assert.match(html,/Teks bacaan, paragraf, surat, atau puisi/);assert.match(html,/Gambar soal/);assert.match(html,/Pilihan ganda kompleks/);assert.match(html,/Tambah soal/);assert.doesNotMatch(html,/Tulis tiap soal dalam 6/);
 page.run("tryoutDraft.questions[0]={type:'multi',topic:'Teks',passage:'Paragraf pertama.\\n\\nParagraf kedua.',image:'data:image/png;base64,YQ==',q:'Pilih dua jawaban.',o:['A','B','C'],a:[0,2],x:'Pembahasan'}");
 html=page.run('tryoutEditorPage()');assert.match(html,/type="checkbox"/);assert.match(html,/Pratinjau gambar soal/);assert.match(html,/Paragraf kedua/);
 page.run("tryoutDraft.questions[0].type='matrix';tryoutDraft.questions[0].o=['Pernyataan satu','Pernyataan dua'];tryoutDraft.questions[0].a=[0,1]");
 html=page.run('tryoutEditorPage()');assert.match(html,/name="q0-truth-0"/);assert.match(html,/name="q0-truth-1"/);
});

test('Student tryout displays a supporting passage, image and Benar/Salah table',()=>{
 const page=portalFixture({data:exampleData()});page.run("exam={type:'tryout:kelas',student_id:'student-raka',questions:[{type:'matrix',topic:'Membaca',passage:'Paragraf satu.\\n\\nParagraf dua.',image:'data:image/png;base64,YQ==',q:'Tentukan Benar atau Salah.',o:['Pernyataan satu','Pernyataan dua'],multi:false}],answers:{0:[0,null]},flags:[],current:0,deadline:Date.now()+600000};d.tryouts=[{id:'kelas',title:'Latihan kelas'}]");
 const html=page.run('examView()');assert.match(html,/question-passage/);assert.match(html,/Paragraf dua/);assert.match(html,/question-image/);assert.match(html,/exam-matrix-row/);assert.match(html,/data-id="0:0"/);assert.match(html,/data-id="1:1"/);
});

test('Tryout results explain each Benar/Salah statement after partial credit',()=>{
 const result={id:'result-matrix',student_id:'student-raka',type:'tryout:kelas',status:'submitted',score:50,correct:0,submitted:Date.now(),answers:{0:[0,null]},questions:[{type:'matrix',topic:'Informasi',passage:'Baca pengumuman.',image:'',q:'Tentukan Benar atau Salah.',o:['Pernyataan satu','Pernyataan dua'],a:[0,1],x:'Periksa kedua pernyataan.'}]};
 const page=portalFixture({data:exampleData(),result});page.run("d.tryouts=[{id:'kelas',title:'Latihan kelas'}]");
 const html=page.run('resultView()');assert.match(html,/Sebagian benar/);assert.match(html,/Pernyataan dua/);assert.match(html,/Kunci: Salah/);
});
