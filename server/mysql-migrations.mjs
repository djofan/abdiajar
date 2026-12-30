import {createHash} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';

export function mysqlMigrationStatements(sql){
 const delimiter='--> statement-breakpoint';
 // Simple migrations may contain several DDL lines without explicit breakpoints.
 // Keep explicit delimiters for routines, whose bodies contain semicolons.
 const parts=sql.includes(delimiter)?sql.split(delimiter):sql.split(/;\s*\n(?=(?:CREATE|ALTER|DROP|INSERT|UPDATE)\b)/i);
 return parts.map(part=>part.replace(/^\s*--[^\n]*$/gm,'').trim()).filter(Boolean);
}

export async function migrateMysql(DB,directory=new URL('../db/mysql/',import.meta.url)){
 const files=(await readdir(directory)).filter(f=>/^\d{4}_[a-z0-9_]+\.sql$/.test(f)).sort();
 if(!files.length)throw new Error('No MySQL migrations were found.');
 const migrations=await Promise.all(files.map(async name=>{const sql=(await readFile(new URL(name,directory),'utf8')).replaceAll('\r\n','\n');return {name,sql,checksum:createHash('sha256').update(sql).digest('hex')};}));
 return DB.migration(async connection=>{
  const [version]=await connection.query('SELECT VERSION() AS version');
  const [major,minor,patch]=version[0].version.split('.').map(Number);
  if(/mariadb/i.test(version[0].version)||major<8||major===8&&minor===0&&patch<19)throw new Error('Use MySQL 8.0.19+ (8.4 recommended).');
  await connection.query("CREATE TABLE IF NOT EXISTS abdiajar_mysql_migrations(name VARCHAR(100) PRIMARY KEY,checksum CHAR(64) NOT NULL,state VARCHAR(12) NOT NULL,applied_at VARCHAR(40)) ENGINE=InnoDB");
  await connection.query('CREATE TABLE IF NOT EXISTS abdiajar_mysql_migration_steps(name VARCHAR(100) NOT NULL,position INT NOT NULL,PRIMARY KEY(name,position)) ENGINE=InnoDB');
  const [existing]=await connection.query('SELECT name,checksum,state FROM abdiajar_mysql_migrations');
  if(!existing.length){
   const [tables]=await connection.query("SELECT table_name FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name IN ('members','students','courses')");
   if(tables.length)throw new Error('This database already contains application tables without migration history. Use a new empty database.');
  }
  const applied=new Map(existing.map(row=>[row.name,row])),added=[];
  await connection.query('CREATE TABLE IF NOT EXISTS abdiajar_mysql_configuration(name VARCHAR(40) PRIMARY KEY,value VARCHAR(40) NOT NULL) ENGINE=InnoDB');
  const [configuration]=await connection.query("SELECT value FROM abdiajar_mysql_configuration WHERE name='guards'");
  const mode=DB.guardMode||'triggers';
  if(configuration.length&&configuration[0].value!==mode)throw new Error('MYSQL_GUARDS differs from the migrated database. Use the original guard mode.');
  if(!configuration.length){
   if(existing.length&&mode!=='triggers')throw new Error('Existing MySQL migrations require their original trigger guard mode.');
   await connection.execute("INSERT INTO abdiajar_mysql_configuration(name,value) VALUES('guards',?)",[mode]);
  }
  for(const {name,sql,checksum} of migrations){
   const previous=applied.get(name);
   if(previous&&previous.checksum!==checksum)throw new Error('An applied MySQL migration has changed: '+name);
   if(previous?.state==='applied')continue;
   if(!previous)await connection.execute("INSERT INTO abdiajar_mysql_migrations(name,checksum,state) VALUES(?,?,'running')",[name,checksum]);
   const [completed]=await connection.execute('SELECT position FROM abdiajar_mysql_migration_steps WHERE name=?',[name]);
   const done=new Set(completed.map(row=>row.position));
   const statements=mysqlMigrationStatements(sql);
   for(let position=0;position<statements.length;position++){
    if(done.has(position))continue;
    const statement=statements[position],trigger=statement.match(/^CREATE TRIGGER `([a-z0-9_]+)`/i);
    // MySQL DDL commits implicitly. Resume interrupted migrations statement by statement.
    if(!(trigger&&mode==='application')){
     if(trigger)await connection.query('DROP TRIGGER IF EXISTS `'+trigger[1]+'`');
     try{await connection.query(statement);}catch(error){throw new Error(`MySQL migration ${name}, statement ${position+1}: ${error.message}`,{cause:error});}
    }
    await connection.execute('INSERT INTO abdiajar_mysql_migration_steps(name,position) VALUES(?,?)',[name,position]);
   }
   await connection.execute("UPDATE abdiajar_mysql_migrations SET state='applied',applied_at=? WHERE name=?",[new Date().toISOString(),name]);
   added.push(name);
  }
  return added;
 });
}
