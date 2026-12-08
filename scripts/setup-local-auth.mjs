import {readFile,writeFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
const root=fileURLToPath(new URL('../',import.meta.url)),file=resolve(root,'.dev.vars');
let contents='';try{contents=await readFile(file,'utf8');}catch(error){if(error.code!=='ENOENT')throw error;}
const existing=contents.match(/^ADMIN_EMAIL=(.*)$/m)?.[1]?.trim().replace(/^['"]|['"]$/g,'');
const email=(process.argv[2]||existing||'admin@abdiajar.local').trim().toLowerCase();
if(!/^[^\s@"'\r\n]+@[^\s@"'\r\n]+\.[^\s@"'\r\n]+$/.test(email))throw new Error('Gunakan alamat email admin yang valid.');
const result=spawnSync(process.execPath,[fileURLToPath(new URL('./create-admin-activation.mjs',import.meta.url)),'http://localhost:3000'],{cwd:root,encoding:'utf8'});
if(result.status!==0)throw new Error(result.stderr||'Tautan aktivasi lokal belum dapat dibuat.');
const activation=JSON.parse(result.stdout.trim());
const values={ADMIN_EMAIL:email,AUTH_LOCAL_HTTP:'true',AUTH_BOOTSTRAP_TOKEN_HASH:activation.tokenHash,AUTH_BOOTSTRAP_EXPIRES_AT:activation.expiresAt};
for(const [key,value] of Object.entries(values)){const pattern=new RegExp('^'+key+'=.*$','gm');if(pattern.test(contents))contents=contents.replace(pattern,()=>key+'='+value);else contents=contents.trimEnd()+'\n'+key+'='+value+'\n';}
await writeFile(file,contents.trimStart().trimEnd()+'\n',{mode:0o600});
console.log(`Aktivasi admin lokal siap untuk ${email}.\nFile: ${activation.filePath}\nJalankan npm run dev, lalu buka file tersebut di browser.\nTautan berlaku 48 jam. Password ditentukan sendiri saat aktivasi.\nKonfigurasi website online tidak diubah.`);
