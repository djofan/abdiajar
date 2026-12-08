import assert from 'node:assert/strict';
import {LocalD1} from './db-fixture.mjs';
import {digest} from '../server/auth.mjs';
import {randomBytes} from 'node:crypto';
import {handleApi} from '../server/api.mjs';
export const identity={admin:['owner-id','owner@example.test'],teacher:['teacher-id','teacher@example.test'],teacher2:['teacher2-id','teacher2@example.test'],student:['student-id','kid@example.test'],other:['other-id','other@example.test']};
export async function fixture(){const DB=new LocalD1(),env={DB,ADMIN_EMAIL:identity.admin[1]},cookies={};DB.db.prepare("INSERT INTO members(id,user_id,email,name,role,active,created_at) VALUES('owner-member',?,?,'Owner','admin',1,?)").run(identity.admin[0],identity.admin[1],new Date().toISOString());
 const request=async(role,path,method='GET',body,origin='https://abdiajar.test')=>{const h={'content-type':'application/json',origin};if(role){if(!cookies[role]){const m=DB.db.prepare('SELECT id FROM members WHERE email=?').get(identity[role][1]);if(m){const token=randomBytes(32).toString('base64url'),now=Date.now();DB.db.prepare('UPDATE members SET user_id=? WHERE id=?').run(identity[role][0],m.id);DB.db.prepare("INSERT OR IGNORE INTO auth_credentials(member_id,password_hash,version,updated_at) VALUES(?,'fixture-only-no-password',1,?)").run(m.id,now);DB.db.prepare('INSERT INTO auth_sessions VALUES(?,?,1,?,?,?)').run(digest(token),m.id,now,now+43200000,now);cookies[role]='__Host-abdiajar_session='+token;}}if(cookies[role])h.cookie=cookies[role];}const response=await handleApi(new Request('https://abdiajar.test/api/'+path,{method,headers:h,body:method==='GET'?undefined:JSON.stringify(body||{})}),env);return {status:response.status,data:await response.json()};};
 let r=await request('admin','bootstrap');assert.equal(r.status,200);const owner=r.data.user.id;
 const create=async(path,b)=>{const r=await request('admin',path,'POST',{id:crypto.randomUUID(),...b});assert.equal(r.status,200,JSON.stringify(r.data));return r.data.id;};
 const teacher=await create('members',{email:identity.teacher[1],name:'Kak Guru',role:'teacher'}),teacher2=await create('members',{email:identity.teacher2[1],name:'Kak Kedua',role:'teacher'});
 const student=await create('students',{name:'Murid A',grade:'6 SD',school:'Sekolah A',studentEmail:identity.student[1]});const other=await create('students',{name:'Murid B',grade:'5 SD',school:'Sekolah B',studentEmail:identity.other[1]});
 const enrollment=await create('enrollments',{studentId:student,programId:'math',teacherId:teacher,total:8,rate:75000}),otherEnrollment=await create('enrollments',{studentId:other,programId:'math',teacherId:teacher2,total:8,rate:90000});
 return {DB,env,request,create,student,other,enrollment,otherEnrollment,teacher,owner};}
