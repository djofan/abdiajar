import assert from 'node:assert/strict';
import {createPool} from 'mysql2/promise';
import {randomBytes} from 'node:crypto';
import {createMysqlDatabase,mysqlConfig} from '../server/mysql-d1.mjs';
import {migrateMysql} from '../server/mysql-migrations.mjs';
import {handleApi} from '../server/api.mjs';
import {digest} from '../server/auth.mjs';

export async function mysqlFixture(t){
 const url=new URL(process.env.MYSQL_TEST_URL);
 assert.ok(['localhost','127.0.0.1'].includes(url.hostname),'Integration tests require a loopback test MySQL instance.');
 const suffix=randomBytes(6).toString('hex'),name='abdiajar_test_'+suffix,account='guard_test_'+suffix,config={MYSQL_URL:url.href,MYSQL_SSL_MODE:'disabled',MYSQL_GUARDS:process.env.MYSQL_TEST_GUARDS||'triggers'};
 const root=createPool(mysqlConfig(config));
 await root.query('CREATE DATABASE `'+name+'`');
 url.pathname='/'+name;
 if(config.MYSQL_GUARDS==='application'){
  // Like the disposable instance's root account, this loopback-only QA user
  // has no password; production connections always require verified TLS.
  const password='';
  await root.query("CREATE USER ?@'localhost' IDENTIFIED BY ?",[account,password]);
  await root.query("GRANT SELECT,INSERT,UPDATE,DELETE,CREATE,ALTER,INDEX,REFERENCES ON `"+name+"`.* TO ?@'localhost'",[account]);
  url.username=account;url.password=password;
 }
 const DB=createMysqlDatabase({...config,MYSQL_URL:url.href});
 t.after(async()=>{await DB.close();assert.match(name,/^abdiajar_test_[a-f0-9]{12}$/);await root.query('DROP DATABASE `'+name+'`');if(config.MYSQL_GUARDS==='application'){assert.match(account,/^guard_test_[a-f0-9]{12}$/);await root.query("DROP USER ?@'localhost'",[account]);}await root.end();});
 await migrateMysql(DB);
 const env={DB,ADMIN_EMAIL:'owner@example.test'},cookies={};
 await DB.prepare("INSERT INTO members(id,email,name,role,created_at) VALUES('owner-member','owner@example.test','Owner','admin',?)").bind(new Date().toISOString()).run();
 const members={admin:'owner-member'};
 const request=async(role,path,method='GET',body)=>{
  if(role&&!cookies[role]){
   const token=randomBytes(32).toString('base64url'),now=Date.now(),id=members[role];assert.ok(id,'Missing fixture member '+role);
   await DB.batch([DB.prepare("INSERT OR IGNORE INTO auth_credentials(member_id,password_hash,version,updated_at) VALUES(?,'test-only',1,?)").bind(id,now),DB.prepare('INSERT INTO auth_sessions VALUES(?,?,1,?,?,?)').bind(digest(token),id,now,now+3600000,now)]);
   cookies[role]='__Host-abdiajar_session='+token;
  }
  const response=await handleApi(new Request('https://app.example/api/'+path,{method,headers:{origin:'https://app.example','content-type':'application/json',cookie:cookies[role]||''},body:method==='GET'?undefined:JSON.stringify(body||{})}),env);
  return {status:response.status,data:await response.json()};
 };
 const create=async(path,body)=>{const r=await request('admin',path,'POST',{id:crypto.randomUUID(),...body});assert.equal(r.status,200,JSON.stringify(r.data));return r.data.id;};
 const teacher=members.teacher=await create('members',{name:'Tutor Utama',email:'tutor@example.test',loginId:'tutor',role:'teacher'});
 const backup=members.backup=await create('members',{name:'Tutor Pengganti',email:'backup@example.test',loginId:'backup',role:'teacher'});
 const student=await create('students',{name:'Siswa A',grade:'6 SD',school:'Sekolah A',studentEmail:'kid@example.test'});
 const other=await create('students',{name:'Siswa B',grade:'6 SD',school:'Sekolah B',studentEmail:'other@example.test'});
 members.student=(await DB.prepare("SELECT id FROM members WHERE email='kid@example.test'").first()).id;
 members.other=(await DB.prepare("SELECT id FROM members WHERE email='other@example.test'").first()).id;
 const createLegacyClass=async b=>{const id=crypto.randomUUID();await DB.prepare('INSERT INTO tutoring_classes(id,course_id,teacher_id,name,kind,capacity,fee_rate,package_sizes,created_at) VALUES(?,?,?,?,?,?,?,?,?)').bind(id,b.courseId,b.teacherId,b.name,b.kind||'private',b.kind==='group'?b.capacity:1,b.feeRate||0,b.packageSizes==null?null:JSON.stringify(b.packageSizes),new Date().toISOString()).run();return id;};
 return {DB,env,request,create,createLegacyClass,teacher,backup,student,other,members};
}
