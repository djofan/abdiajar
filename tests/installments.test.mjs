import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from './api-fixture.mjs';

test('admin bills the whole class and records unlimited partial payments without overpaying',async()=>{
 const f=await fixture();
 const classId=await f.createLegacyClass({courseId:'math',teacherId:f.teacher,name:'Matematika Raka'});
 f.DB.db.prepare('UPDATE enrollments SET class_id=? WHERE id=?').run(classId,f.enrollment);
 const create=await f.request('admin','invoices','POST',{id:crypto.randomUUID(),enrollmentId:f.enrollment,totalAmount:3000000,due:'2099-01-01'});
 assert.equal(create.status,200,JSON.stringify(create.data));
 const invoiceId=create.data.id;
 assert.equal((await f.request('admin','invoices','POST',{id:crypto.randomUUID(),enrollmentId:f.enrollment,totalAmount:3000000,due:'2099-01-01'})).status,409);
 assert.equal((await f.request('admin','invoices/'+invoiceId,'PATCH',{action:'confirm',reference:'Tidak berlaku',method:'Tunai',revision:0})).status,400);
 const paidOn=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 let revision=0;
 for(const amount of [500000,700000]){
  const result=await f.request('admin','invoices/'+invoiceId,'PATCH',{id:crypto.randomUUID(),action:'record-payment',amount,paidOn,method:'Transfer bank',reference:'Cicilan',revision});
  assert.equal(result.status,200,JSON.stringify(result.data));revision++;
 }
 assert.equal((await f.request('student','invoices/'+invoiceId,'PATCH',{action:'record-payment',amount:100000,paidOn,method:'Tunai',revision})).status,403);
 assert.equal((await f.request('admin','invoices/'+invoiceId,'PATCH',{id:crypto.randomUUID(),action:'record-payment',amount:1800001,paidOn,method:'Tunai',revision})).status,409);
 let student=(await f.request('student','bootstrap')).data;
 assert.equal(student.invoices.find(i=>i.id===invoiceId).paid_amount,1200000);
 assert.equal(student.invoices.find(i=>i.id===invoiceId).payment_history.length,2);
 assert.equal(student.finance.outstanding,1800000);
 const admin=(await f.request('admin','bootstrap')).data;
 assert.equal(admin.school.invoices.find(i=>i.id===invoiceId).paid_amount,1200000);
 assert.equal(admin.school.summary.outstanding,1800000);
 assert.equal((await f.request('admin','invoices/'+invoiceId,'PATCH',{action:'void',reason:'Batal',revision})).status,409);
 assert.equal((await f.request('admin','invoices/'+invoiceId,'PATCH',{id:crypto.randomUUID(),action:'record-payment',amount:100000,paidOn,method:'Tunai',revision:0})).status,409);
 const final=await f.request('admin','invoices/'+invoiceId,'PATCH',{id:crypto.randomUUID(),action:'record-payment',amount:1800000,paidOn,method:'Tunai',revision});
 assert.equal(final.status,200,JSON.stringify(final.data));
 student=(await f.request('student','bootstrap')).data;
 assert.equal(student.invoices.find(i=>i.id===invoiceId).status,'paid');
 assert.equal(student.invoices.find(i=>i.id===invoiceId).payment_history.length,3);
 assert.equal(student.finance.outstanding,0);
 assert.equal(student.finance.paid,3000000);
});
