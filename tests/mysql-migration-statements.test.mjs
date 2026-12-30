import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mysqlMigrationStatements} from '../server/mysql-migrations.mjs';

test('MySQL migration separates class billing DDL without changing its checksum',()=>{
 const sql=readFileSync(new URL('../db/mysql/0008_class_invoice_installments.sql',import.meta.url),'utf8').replaceAll('\r\n','\n');
 const statements=mysqlMigrationStatements(sql);
 assert.equal(statements.length,2);
 assert.match(statements[0],/^ALTER TABLE invoices ADD COLUMN billing_kind/);
 assert.match(statements[1],/^CREATE TABLE invoice_payments/);
});

test('MySQL migration keeps explicit trigger blocks intact',()=>{
 const sql=readFileSync(new URL('../db/mysql/0000_initial.sql',import.meta.url),'utf8').replaceAll('\r\n','\n');
 const statements=mysqlMigrationStatements(sql);
 assert.equal(statements.length,45);
 assert.ok(statements.some(statement=>statement.includes("SIGNAL SQLSTATE '45000'")&&statement.startsWith('CREATE TRIGGER')));
});
