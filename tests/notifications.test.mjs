import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from './api-fixture.mjs';
import {portalFixture,exampleData} from './portal-fixture.mjs';

test('notifications show activities only to the right roles and class participants',async()=>{
 const f=await fixture();
 const classId=await f.createLegacyClass({courseId:'math',teacherId:f.teacher,name:'Kelas Raka'});
 const otherClass=await f.createLegacyClass({courseId:'math',teacherId:f.DB.db.prepare('SELECT id FROM members WHERE email=?').get('teacher2@example.test').id,name:'Kelas lain'});
 f.DB.db.prepare('UPDATE enrollments SET class_id=? WHERE id=?').run(classId,f.enrollment);
 f.DB.db.prepare('UPDATE enrollments SET class_id=? WHERE id=?').run(otherClass,f.otherEnrollment);
 const studentMember=f.DB.db.prepare("SELECT id FROM members WHERE email='kid@example.test'").get().id;
 const otherMember=f.DB.db.prepare("SELECT id FROM members WHERE email='other@example.test'").get().id;
 const add=(id,memberId,action,entityId)=>f.DB.db.prepare('INSERT INTO audit_log(id,member_id,action,entity_id,description,created_at) VALUES(?,?,?,?,?,?)').run(id,memberId,action,entityId,'Sensitive internal detail','2026-12-25T10:00:00.000Z');
 add('note-teacher',f.teacher,'tryout.create',classId);
 add('note-student',studentMember,'request.create',f.enrollment);
 add('note-other',otherMember,'request.create',f.otherEnrollment);
 add('note-admin',f.owner,'meeting.update',classId);
 const admin=(await f.request('admin','bootstrap')).data.notifications;
 const teacher=(await f.request('teacher','bootstrap')).data.notifications;
 const student=(await f.request('student','bootstrap')).data.notifications;
 assert.ok(admin.some(n=>n.id==='note-teacher'));
 assert.ok(admin.some(n=>n.id==='note-student'));
 assert.ok(!admin.some(n=>n.id==='note-admin'));
 assert.ok(teacher.some(n=>n.id==='note-student'));
 assert.ok(teacher.some(n=>n.id==='note-admin'));
 assert.ok(!teacher.some(n=>n.id==='note-other'));
 assert.ok(student.some(n=>n.id==='note-teacher'));
 assert.ok(student.some(n=>n.id==='note-admin'));
 assert.ok(!student.some(n=>n.id==='note-other'));
 assert.ok(!student.some(n=>n.message.includes('Sensitive')));
 const marked=await f.request('student','notifications/note-teacher','PATCH');
 assert.equal(marked.status,200);
 assert.ok((await f.request('student','bootstrap')).data.notifications.find(n=>n.id==='note-teacher').readAt);
 assert.equal((await f.request('student','notifications/note-other','PATCH')).status,404);
});

test('notification dropdown uses text and read status without the old schedule shortcut',()=>{
 const data=exampleData();
 data.notifications=[{id:'one',actor:'Kak Guru',role:'teacher',message:'Laporan belajar diterbitkan.',createdAt:'2026-12-25T10:00:00.000Z',readAt:null}];
 const page=portalFixture({data});
 const html=page.run('notificationMenu()');
 assert.match(html,/Tandai dibaca/);
 assert.match(html,/notification-read/);
 assert.doesNotMatch(html,/Buka detail|sesi belajar hari ini|Jadwal mengajar/);
});
