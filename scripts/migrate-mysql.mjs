import {createMysqlDatabase} from '../server/mysql-d1.mjs';
import {migrateMysql} from '../server/mysql-migrations.mjs';
if(!process.env.MYSQL_URL)throw new Error('Set MYSQL_URL in the server environment first.');
const DB=createMysqlDatabase();
try{const added=await migrateMysql(DB);console.log(added.length?'Applied MySQL migrations: '+added.join(', '):'MySQL migrations are up to date.');}finally{await DB.close();}
