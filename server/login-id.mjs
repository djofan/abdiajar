import {createHash} from 'node:crypto';
import {loginId,fail} from './domain.mjs';

// Contact email and internal member IDs stay unchanged when the login ID changes.
export async function availableLoginId(db,address,reserved=new Set()){
 const existing=await db.prepare('SELECT l.login_id FROM auth_login_ids l JOIN members m ON m.id=l.member_id WHERE m.email=?').bind(address).first();
 if(existing)return existing.login_id;
 let base=address.split('@')[0].toLowerCase().replace(/[^a-z0-9._-]/g,'-').replace(/^[^a-z0-9]+/,'').slice(0,40);
 if(base.length<3)base='akun-'+(base||'baru');
 const taken=async value=>reserved.has(value)||!!await db.prepare('SELECT member_id FROM auth_login_ids WHERE login_id=?').bind(value).first();
 let value=base;
 if(await taken(value))value=base.slice(0,29)+'-'+createHash('sha256').update(address).digest('hex').slice(0,10);
 if(await taken(value))fail(409,'ID login otomatis sudah digunakan. Tambahkan akun melalui Akun & Akses dengan ID yang berbeda.','conflict');
 reserved.add(value);return loginId(value);
}

export async function ensureLoginId(db,m){
 const value=await availableLoginId(db,m.email);
 await db.prepare('INSERT INTO auth_login_ids(member_id,login_id) VALUES(?,?) ON CONFLICT(member_id) DO NOTHING').bind(m.id,value).run();
 return (await db.prepare('SELECT login_id FROM auth_login_ids WHERE member_id=?').bind(m.id).first()).login_id;
}
