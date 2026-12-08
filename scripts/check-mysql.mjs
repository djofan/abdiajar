import {createMysqlDatabase} from '../server/mysql-d1.mjs';

if(!process.env.MYSQL_URL)throw new Error('Set MYSQL_URL in the server environment first.');
const DB=createMysqlDatabase();
try{
 // The adapter also obtains and releases its named lock. No tables or records
 // are created by this preflight, and no credentials are printed.
 const result=await DB.migration(async connection=>{
  const [[version]]=await connection.query('SELECT VERSION() AS version');
  const [tls]=await connection.query("SHOW SESSION STATUS LIKE 'Ssl_cipher'");
  const [[tables]]=await connection.query("SELECT count(*) AS n FROM information_schema.tables WHERE table_schema=DATABASE()");
  return {connected:true,version:version.version,encrypted:Boolean(tls[0]?.Value),guardMode:DB.guardMode,tables:tables.n,namedLock:true};
 });
 console.log(JSON.stringify(result));
}catch(error){
 const details=String(error.message||'');
 const message=/certificate|self.signed|SSL|TLS/i.test(details)?'MySQL TLS verification failed. Obtain the correct CA and hostname from the database provider; do not disable TLS verification.':error.code==='ER_ACCESS_DENIED_ERROR'?'MySQL authentication failed. Check the server credentials.':error.code==='ER_DBACCESS_DENIED_ERROR'?'The MySQL account cannot access the configured database.':'MySQL preflight failed. Check network access, database permissions and named-lock support.';
 console.error(message);process.exitCode=1;
}finally{await DB.close();}
