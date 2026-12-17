import {randomBytes,createHash} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
const target=process.argv[2]||process.env.APP_URL;
if(!target)throw new Error('Masukkan URL aplikasi: node scripts/create-admin-activation.mjs https://nama-aplikasi.vercel.app');
const origin=new URL(target);
if(origin.protocol!=='https:'&&!(origin.protocol==='http:'&&['127.0.0.1','localhost'].includes(origin.hostname)))throw new Error('Gunakan origin HTTPS.');
const local=origin.protocol==='http:'&&['localhost','127.0.0.1'].includes(origin.hostname);
const file=resolve(local?'outputs/aktifkan-admin-lokal.html':'outputs/aktifkan-admin.html'),token=randomBytes(32).toString('base64url');
const expiresAt=Date.now()+48*60*60*1000,url=new URL('/admin#aktifkan='+token,origin);
await mkdir(dirname(file),{recursive:true});
await writeFile(file,`<!doctype html><html lang="id"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="no-referrer"><title>Aktivasi admin Abdiajar${local?' lokal':''}</title><style>body{font:16px/1.8 system-ui;color:#243553;max-width:580px;margin:9vh auto;padding:28px;background:#f4f7ff}h1{font-size:28px}a{display:inline-block;padding:14px 22px;background:#3b60d9;color:#fff;border-radius:10px;text-decoration:none}small{color:#657593}</style><h1>Aktifkan admin Abdiajar${local?' lokal':''}</h1><p>Buka tombol di bawah, lalu tentukan password Anda sendiri. Setelah aktif, masuk ke web memakai ID login yang ditampilkan saat aktivasi dan password tersebut.${local?' Akun dan data lokal terpisah dari website online.':''}</p><p><a href="${url.href}" target="_blank" rel="noreferrer">Aktifkan akun admin${local?' lokal':''}</a></p><p><small>Berlaku hingga ${new Date(expiresAt).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'})} WIB. Tautan pribadi sekali pakai. Jangan bagikan file ini. ${local?'Jika kedaluwarsa, jalankan npm run auth:local lalu mulai ulang server lokal.':'Jika sudah kedaluwarsa, buat tautan baru melalui helper dan perbarui kedua environment aktivasi lalu deploy ulang.'}</small></p></html>`,{mode:0o600});
// Only the digest and expiry belong in runtime configuration. Never print the raw token.
console.log(JSON.stringify({tokenHash:createHash('sha256').update(token).digest('hex'),expiresAt:String(expiresAt),filePath:file}));
