import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

if(process.env.MYSQL_URL){
 await import('./migrate-mysql.mjs');
}else if(process.env.VERCEL){
 throw new Error('Vercel requires MYSQL_URL. Connect a hosted MySQL database and redeploy.');
}else{
 console.log('Local build verification only: no remote database configured; migrations skipped.');
}
const build=spawnSync(process.execPath,[fileURLToPath(new URL('../node_modules/next/dist/bin/next',import.meta.url)),'build','--webpack'],{stdio:'inherit'});
if(build.error)throw build.error;
process.exitCode=build.status??1;
