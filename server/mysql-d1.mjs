import {createHash} from 'node:crypto';
import {createPool} from 'mysql2/promise';
import {beforeMysqlWrite,afterMysqlWrite,validateMysqlState} from './mysql-guards.mjs';

const primaryKeys={auth_credentials:'member_id',auth_login_ids:'member_id',auth_rate_limits:'key',material_reads:'user_id',notification_reads:'member_id'};
const internalColumns=new Set(['active_user_id','open_invoice_id','pending_session_id','active_student_email','active_attendance_id','active_class_id']);
const outsideStrings=(sql,convert)=>sql.split(/('(?:''|\\.|[^'\\])*'|`[^`]*`)/g).map((part,index)=>index%2?part:convert(part)).join('');

export function mysqlSQL(source){
 let sql=source.trim(),returning=/\s+RETURNING\s+count\s*$/i.test(sql);
 if(returning)sql=sql.replace(/\s+RETURNING\s+count\s*$/i,'');
 const ignored=/^INSERT\s+OR\s+IGNORE\s+/i.test(sql);
 sql=sql.replace(/^INSERT\s+OR\s+IGNORE\s+/i,'INSERT ');
 const table=sql.match(/^INSERT\s+INTO\s+`?(\w+)`?/i)?.[1];
 sql=sql.replace(/\s+ON CONFLICT\s*\(([^)]+)\)\s+DO NOTHING\s*$/i,(_all,column)=>` ON DUPLICATE KEY UPDATE \`${column.trim()}\`=\`${table}\`.\`${column.trim()}\``);
 sql=sql.replace(/\s+ON CONFLICT\s*\([^)]+\)\s+DO UPDATE SET\s+/i,' ON DUPLICATE KEY UPDATE ');
 if(ignored&&!/ON DUPLICATE KEY/i.test(sql)){
  const key=primaryKeys[table]||'id';sql+=` ON DUPLICATE KEY UPDATE \`${key}\`=\`${table}\`.\`${key}\``;
 }
 sql=outsideStrings(sql,part=>part.replace(/\bexcluded\.(\w+)/gi,'VALUES($1)').replace(/\bAS INTEGER\b/gi,'AS SIGNED').replace(/\bchanges\(\)/gi,'ROW_COUNT()').replace(/\b([\w.]+) IS NOT \?/gi,'NOT ($1 <=> ?)').replace(/\bkey\b/g,'`key`'));
 // MySQL requires DUAL for INSERT ... SELECT values WHERE conditions.
 sql=sql.replace(/\bSELECT\s+([^;]*?)\s+WHERE\b/gi,(all,fields)=>/\bFROM\b|\bSELECT\b/i.test(fields)?all:`SELECT ${fields} FROM DUAL WHERE`);
 // Materialize reads of an UPDATE target; MySQL otherwise rejects SQLite's guard subqueries.
 const target=sql.match(/^UPDATE\s+(\w+)/i)?.[1];
 if(target)sql=sql.replace(new RegExp('\\b(FROM|JOIN)\\s+'+target+'\\b(\\s+(?:AS\\s+)?[a-zA-Z_]\\w*)?','gi'),(all,keyword,alias='')=>{
  const reserved=/^\s+(?:WHERE|JOIN|LEFT|RIGHT|INNER|ON|GROUP|ORDER|LIMIT|SET|UNION|HAVING)\b/i.test(alias);
  return `${keyword} (SELECT * FROM \`${target}\`)${!alias||reserved?' AS `'+target+'`':''}${alias}`;
 });
 return {sql,returning};
}

export function mysqlConfig(env=process.env){
 const target=new URL(env.MYSQL_URL||'');
 if(!['mysql:','mysqls:'].includes(target.protocol))throw new Error('MYSQL_URL must begin with mysql://.');
 const database=decodeURIComponent(target.pathname.slice(1));
 if(!database||database.includes('/'))throw new Error('MYSQL_URL must contain a database name.');
 const local=['localhost','127.0.0.1','[::1]'].includes(target.hostname);
 const insecure=env.MYSQL_SSL_MODE==='disabled';
 if(insecure&&(!local||env.VERCEL))throw new Error('Disabling MySQL TLS is only permitted for loopback development.');
 const limit=Number(env.MYSQL_CONNECTION_LIMIT||3);
 if(!Number.isInteger(limit)||limit<1||limit>10)throw new Error('MYSQL_CONNECTION_LIMIT must be between 1 and 10.');
 return {host:target.hostname.replace(/^\[|\]$/g,''),port:Number(target.port||3306),user:decodeURIComponent(target.username),password:decodeURIComponent(target.password),database,charset:'utf8mb4',connectionLimit:env.VERCEL?1:limit,maxIdle:env.VERCEL?0:1,idleTimeout:env.VERCEL?1000:30000,waitForConnections:true,queueLimit:50,connectTimeout:15000,enableKeepAlive:true,decimalNumbers:true,supportBigNumbers:true,bigNumberStrings:false,multipleStatements:false,flags:'-FOUND_ROWS',allowPublicKeyRetrieval:insecure,ssl:insecure?undefined:{rejectUnauthorized:true,verifyIdentity:true,...(env.MYSQL_SSL_CA?{ca:env.MYSQL_SSL_CA.replaceAll('\\n','\n')}:{})}};
}

export function createMysqlDatabase(env=process.env){
 const guardMode=env.MYSQL_GUARDS||'triggers';
 if(!['triggers','application'].includes(guardMode))throw new Error('MYSQL_GUARDS must be triggers or application.');
 const config=mysqlConfig(env),pool=createPool(config);
 const lockName='abdiajar:'+createHash('sha256').update(config.database).digest('hex').slice(0,40);
 const owner=Symbol('mysql');
 const transactions=new WeakMap();let verified=false;
 async function connect(verify=true){
  const connection=await pool.getConnection();
  try{
   await connection.query("SET SESSION sql_mode=CONCAT(@@sql_mode,',PIPES_AS_CONCAT'), SESSION optimizer_switch='derived_merge=off', SESSION transaction_isolation='READ-COMMITTED'");
   if(verify&&!verified){
    const [rows]=await connection.query("SELECT value FROM abdiajar_mysql_configuration WHERE name='guards'");
    if(rows[0]?.value!==guardMode)throw new Error('MYSQL_GUARDS differs from the migrated database. Check the server configuration.');
    verified=true;
   }
   return connection;
  }catch(error){connection.release();throw error;}
 }
 async function locked(callback,{transaction=true}={}){
  const connection=await connect(transaction);let acquired=false;
  try{
   const [rows]=await connection.execute('SELECT GET_LOCK(?,20) AS acquired',[lockName]);
   if(rows[0].acquired!==1)throw new Error('Database is busy. Please try again.');
   acquired=true;
   if(transaction){await connection.beginTransaction();transactions.set(connection,new Set());}
   const result=await callback(connection);
   if(transaction&&guardMode==='application')await validateMysqlState(connection,transactions.get(connection));
   if(transaction)await connection.commit();
   return result;
  }catch(error){if(transaction)await connection.rollback();throw error;}finally{transactions.delete(connection);if(acquired)await connection.execute('SELECT RELEASE_LOCK(?)',[lockName]).catch(()=>{});connection.release();}
 }
 async function write(connection,sql,args){
  const guard=guardMode==='application'?await beforeMysqlWrite(connection,sql,args):null;
  const result=await connection.execute(sql,args);
  if(result[0].affectedRows){
   const table=sql.match(/^(?:INSERT\s+INTO|UPDATE|DELETE\s+FROM)\s+`?(\w+)`?/i)?.[1];
   if(table)transactions.get(connection)?.add(table);
   if(guard)await afterMysqlWrite(connection,guard);
  }
  return result;
 }
 async function synchronizeLegacy(connection,sql){
  if(/^INSERT\s+INTO\s+enrollments\b/i.test(sql)){
   const [rows]=await connection.query("SELECT e.*,p.name AS course_name,s.name AS student_name FROM enrollments e JOIN courses p ON p.id=e.program_id JOIN students s ON s.id=e.student_id WHERE e.class_id IS NULL");
   for(const e of rows){
    const id='legacy-'+e.id;
    await connection.execute("INSERT INTO tutoring_classes(id,course_id,teacher_id,name,kind,capacity,fee_rate,status,created_at) VALUES(?,?,?,?,'private',1,0,?,?)",[id,e.program_id,e.teacher_id,e.course_name+' — '+e.student_name,e.status==='active'?'active':'paused',e.created_at]);
    await connection.execute('UPDATE enrollments SET class_id=? WHERE id=?',[id,e.id]);
   }
  }
  if(/^UPDATE\s+enrollments\b/i.test(sql)){
   await connection.query("UPDATE tutoring_classes c JOIN enrollments e ON c.id=e.class_id SET c.teacher_id=e.teacher_id,c.status=CASE WHEN e.status='active' THEN 'active' ELSE 'paused' END,c.revision=c.revision+1 WHERE e.class_id=CONCAT('legacy-',e.id) AND e.closed_at IS NULL AND (NOT(c.teacher_id <=> e.teacher_id) OR c.status<>CASE WHEN e.status='active' THEN 'active' ELSE 'paused' END)");
  }
  if(/^INSERT\s+INTO\s+sessions\b/i.test(sql)){
   const [rows]=await connection.query('SELECT s.*,e.class_id,e.teacher_id FROM sessions s JOIN enrollments e ON e.id=s.enrollment_id WHERE s.class_meeting_id IS NULL');
   for(const s of rows){
    const id='legacy-'+s.id;
    await write(connection,'INSERT INTO class_meetings(id,class_id,teacher_id,date,time,duration,mode,meeting,location,note,status,revision,created_by,created_at,closed_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',[id,s.class_id,s.teacher_id,s.date,s.time,s.duration,s.mode,s.meeting,s.location,s.note,s.status,s.revision,s.created_by,s.created_at,s.completed_at]);
    await connection.execute('UPDATE sessions SET class_meeting_id=? WHERE id=?',[id,s.id]);
   }
  }
  if(/^UPDATE\s+sessions\b/i.test(sql)){
   const [rows]=await connection.query("SELECT s.* FROM sessions s JOIN class_meetings x ON x.id=s.class_meeting_id WHERE s.class_meeting_id=CONCAT('legacy-',s.id) AND (s.date<>x.date OR s.time<>x.time OR s.duration<>x.duration OR s.mode<>x.mode OR s.meeting<>x.meeting OR s.location<>x.location OR s.note<>x.note OR s.status<>x.status OR NOT(COALESCE(s.closed_at,s.completed_at) <=> x.closed_at))");
   for(const s of rows)await write(connection,'UPDATE class_meetings SET date=?,time=?,duration=?,mode=?,meeting=?,location=?,note=?,status=?,closed_at=?,revision=revision+1 WHERE id=?',[s.date,s.time,s.duration,s.mode,s.meeting,s.location,s.note,s.status,s.closed_at||s.completed_at,s.class_meeting_id]);
  }
 }
 async function execute(connection,statement,previousChanges=0){
  const compiled=mysqlSQL(statement.sql),returning=compiled.returning;
  const sql=outsideStrings(compiled.sql,part=>part.replace(/\bROW_COUNT\(\)/gi,String(previousChanges)));
  let rows;
  try{[rows]=await write(connection,sql,statement.args);}catch(error){
   if(error.code==='ER_DUP_ENTRY'){
    const index=String(error.sqlMessage||'').match(/for key '([^']+)'/)?.[1]||'unique_index';
    const field=index.includes('auth_login_ids')?'auth_login_ids.login_id':index;
    throw new Error('UNIQUE constraint failed: '+field,{cause:error});
   }
   throw error;
  }
  if(returning){
   if(!/^INSERT INTO auth_rate_limits\b/i.test(sql))throw new Error('Unsupported RETURNING statement.');
   const [result]=await connection.execute('SELECT count FROM auth_rate_limits WHERE `key`=?',[statement.args[0]]);
   return {success:true,results:result,meta:{changes:rows.affectedRows}};
  }
  if(rows.affectedRows)await synchronizeLegacy(connection,sql);
  return {success:true,results:Array.isArray(rows)?rows.map(row=>Object.fromEntries(Object.entries(row).filter(([key])=>!internalColumns.has(key)))):[],meta:{changes:rows.affectedRows||0,last_row_id:rows.insertId||0}};
 }
 async function single(statement){
  if(!/^\s*(SELECT|WITH)\b/i.test(statement.sql))return locked(connection=>execute(connection,statement));
  const connection=await connect();try{return await execute(connection,statement);}finally{connection.release();}
 }
 function prepare(sql,args=[]){
  return {owner,sql,args,bind(...values){return prepare(sql,values);},async first(column){const {results}=await single(this),row=results[0];return row?(column===undefined?row:row[column]):null;},async all(){return single(this);},async run(){return single(this);}};
 }
 return {guardMode,prepare,withSession(){return this;},async batch(statements){if(statements.some(s=>s.owner!==owner))throw new Error('A batch must use statements from the same database.');return locked(async connection=>{const result=[];for(const s of statements)result.push(await execute(connection,s,result.at(-1)?.meta.changes||0));return result;});},migration:callback=>locked(callback,{transaction:false}),close:()=>pool.end()};
}
