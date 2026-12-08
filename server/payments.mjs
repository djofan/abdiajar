import {createHash,timingSafeEqual} from 'node:crypto';
import {fail,text} from './domain.mjs';
const stmt=(db,sql,args=[])=>db.prepare(sql).bind(...args);
const one=(db,sql,args=[])=>stmt(db,sql,args).first();

export async function midtransRequest(env,production,path,{method='GET',body}={}){
 const host=path==='snap/v1/transactions'?(production?'https://app.midtrans.com':'https://app.sandbox.midtrans.com'):(production?'https://api.midtrans.com':'https://api.sandbox.midtrans.com');
 let response;try{response=await fetch(`${host}/${path}`,{method,headers:{Authorization:`Basic ${btoa(env.MIDTRANS_SERVER_KEY+':')}`,'content-type':'application/json',accept:'application/json'},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(12000)});}catch{fail(502,'Layanan pembayaran belum merespons. Periksa status sebelum mencoba lagi.','gateway_unavailable');}
 let data;try{data=await response.json();}catch{fail(502,'Respons layanan pembayaran tidak valid.','gateway_unavailable');}
 if(response.status===404||String(data.status_code)==='404')return {notFound:true};
 if(!response.ok||data.error_messages)fail(502,response.status===401?'Kunci pembayaran belum valid. Hubungi admin.':'Pembayaran belum dapat diproses. Coba Periksa status terlebih dahulu.','gateway_unavailable');return data;
}

export function verifiedPaymentState(data,order){
 if(data.order_id!==order.order_id||!Number.isFinite(Number(data.gross_amount))||Number(data.gross_amount)!==order.amount||(data.currency&&data.currency!=='IDR'))fail(502,'Identitas atau jumlah pembayaran tidak cocok. Hubungi admin.','payment_mismatch');
 const transaction=String(data.transaction_status||'').toLowerCase(),fraud=String(data.fraud_status||'').toLowerCase();
 const paid=(transaction==='settlement'||transaction==='capture')&&(!fraud||fraud==='accept')&&(!data.status_code||String(data.status_code)==='200');
 return paid?(order.production?'paid':'sandbox_paid'):['deny','cancel','expire','failure'].includes(transaction)?'failed':['refund','partial_refund','chargeback','partial_chargeback'].includes(transaction)?'refunded':'pending';
}

export async function syncPaymentOrder(db,env,order,actor=null){
 const data=await midtransRequest(env,!!order.production,`v2/${encodeURIComponent(order.order_id)}/status`);
 if(data.notFound)return {status:'pending',paid:false,message:'Pembayaran belum dilakukan. Lanjutkan pada tautan pembayaran yang tersedia.'};
 let status=verifiedPaymentState(data,order);
 const current=await one(db,'SELECT * FROM payment_orders WHERE id=?',[order.id]);
 if(!current)fail(404,'Pembayaran tidak ditemukan.');
 // Old/repeated notifications cannot undo a recorded success or refund.
 if(current.status==='refunded'||['paid','sandbox_paid'].includes(current.status)&&!['paid','sandbox_paid','refunded'].includes(status))status=current.status;
 const invoice=await one(db,'SELECT * FROM invoices WHERE id=?',[order.invoice_id]);if(!invoice||invoice.amount!==order.amount)fail(409,'Nominal tagihan berubah. Hubungi admin untuk rekonsiliasi.','payment_mismatch');
 const actorId=actor?.id||invoice.created_by,now=new Date().toISOString();
 const audit=(action,description)=>stmt(db,'INSERT INTO audit_log(id,member_id,action,entity_id,description,created_at) SELECT ?,?,?,?,?,? WHERE changes()>0',[crypto.randomUUID(),actorId,action,invoice.id,description,now]);
 const updates=[stmt(db,'UPDATE payment_orders SET status=? WHERE id=? AND status=? AND status<>?',[status,order.id,current.status,status]),audit('payment.status',`${actor?'Pemeriksaan':'Notifikasi otomatis'} Midtrans: ${status}.`)];
 if(status==='paid'&&order.production)updates.push(stmt(db,"UPDATE invoices SET status='paid',method='Midtrans',reference=?,paid_at=?,revision=revision+1 WHERE id=? AND amount=? AND status IN ('unpaid','pending') AND EXISTS(SELECT 1 FROM payment_orders WHERE id=? AND status='paid')",[order.order_id,now,invoice.id,order.amount,order.id]),audit('invoice.auto-paid','Pembayaran paket dikonfirmasi otomatis melalui Midtrans.'));
 await db.batch(updates);
 const stored=await one(db,'SELECT status FROM invoices WHERE id=?',[invoice.id]),paid=status==='paid'&&!!order.production&&stored.status==='paid';
 return {status,paid,sandbox:!order.production,message:status==='sandbox_paid'?'Pembayaran sandbox berhasil. Tagihan asli tetap belum dibayar.':paid?'Pembayaran paket sudah terverifikasi lunas otomatis.':status==='paid'?'Pembayaran diterima; status tagihan perlu diperiksa admin.':status==='failed'?'Pembayaran gagal atau kedaluwarsa. Anda dapat mencoba kembali.':status==='refunded'?'Pembayaran dikembalikan. Hubungi admin untuk rekonsiliasi.':'Pembayaran masih menunggu penyelesaian.'};
}

export async function paymentNotification(db,request,env,body){
 if(!env.MIDTRANS_SERVER_KEY||!env.MIDTRANS_SIGNATURE_SECRET_KEY)fail(503,'Notifikasi pembayaran belum dikonfigurasi.','payment_not_configured');
 const url=new URL(request.url);if(url.protocol!=='https:'&&!(env.AUTH_LOCAL_HTTP==='true'&&['localhost','127.0.0.1','[::1]'].includes(url.hostname)))fail(400,'Notifikasi pembayaran memerlukan HTTPS.');
 const orderId=text(body.order_id,'Order ID',100);
 if(typeof body.status_code!=='string'||!/^\d{3}$/.test(body.status_code)||typeof body.gross_amount!=='string'||!/^\d{1,14}(?:\.\d{1,2})?$/.test(body.gross_amount)||typeof body.signature_key!=='string'||! /^[a-f0-9]{128}$/i.test(body.signature_key))fail(403,'Notifikasi pembayaran tidak valid.','invalid_signature');
 // Midtrans uses its separate Signature Secret Key for notifications.
 const expected=createHash('sha512').update(orderId+body.status_code+body.gross_amount+env.MIDTRANS_SIGNATURE_SECRET_KEY).digest();
 if(!timingSafeEqual(expected,Buffer.from(body.signature_key,'hex')))fail(403,'Notifikasi pembayaran tidak valid.','invalid_signature');
 const order=await one(db,'SELECT * FROM payment_orders WHERE order_id=?',[orderId]);if(!order)return {received:true,ignored:true};
 if(!!order.production!==(env.MIDTRANS_IS_PRODUCTION==='true'))fail(409,'Mode notifikasi tidak sesuai konfigurasi pembayaran.','payment_mode_mismatch');
 if(Number(body.gross_amount)!==order.amount)fail(400,'Nominal notifikasi tidak sesuai.','payment_mismatch');
 // Fetch the current provider state; never trust the notification status itself.
 const result=await syncPaymentOrder(db,env,order);return {received:true,...result};
}
