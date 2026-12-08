import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {loginId} from '../server/domain.mjs';

test('Login-ID migration handles duplicate/invalid prefixes without changing existing accounts or credentials',t=>{
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());db.exec('PRAGMA foreign_keys=ON');
 const root=new URL('../drizzle/',import.meta.url),files=readdirSync(root).filter(f=>f.endsWith('.sql')).sort();
 for(const file of files.filter(f=>f<'0003'))db.exec(readFileSync(new URL(file,root),'utf8'));
 const contacts=['admin@abdiajar.test','pengajar@abdiajar.test','siswa@abdiajar.test','orangtua@abdiajar.test','same@one.test','SAME@two.test','a@one.test','a+tag@one.test','é@one.test','akun-1@one.test','x'.repeat(41)+'@one.test'];
 contacts.forEach((address,i)=>db.prepare('INSERT INTO members(id,email,name,role,active,created_at) VALUES(?,?,?,?,?,?)').run('old-'+i,address,'Old '+i,i===0?'admin':'student',i===4?0:1,'2026-11-01'));
 db.exec("INSERT INTO auth_credentials VALUES('old-0','existing-salted-hash',7,123); INSERT INTO auth_sessions VALUES('existing-session-hash','old-0',7,100,9999999999999,100)");
 const before=db.prepare('SELECT * FROM members ORDER BY id').all();
 db.exec(readFileSync(new URL('0003_faithful_umar.sql',root),'utf8'));
 const ids=db.prepare('SELECT member_id,login_id FROM auth_login_ids').all();assert.equal(ids.length,contacts.length);assert.equal(new Set(ids.map(a=>a.login_id)).size,contacts.length);
 for(const a of ids)assert.equal(loginId(a.login_id),a.login_id);
 for(const [i,expected] of ['admin','pengajar','siswa','orangtua'].entries())assert.equal(ids.find(a=>a.member_id==='old-'+i).login_id,expected);
 assert.deepEqual(db.prepare('SELECT * FROM members ORDER BY id').all(),before);
 assert.equal(db.prepare('SELECT password_hash,version FROM auth_credentials').get().password_hash,'existing-salted-hash');
 assert.equal(db.prepare('SELECT credential_version FROM auth_sessions').get().credential_version,7);
 assert.throws(()=>db.prepare('UPDATE auth_login_ids SET login_id=? WHERE member_id=?').run('Admin','old-0'),/CHECK constraint/);
 assert.throws(()=>db.prepare('UPDATE auth_login_ids SET login_id=? WHERE member_id=?').run('admin','old-1'),/UNIQUE constraint/);
});
