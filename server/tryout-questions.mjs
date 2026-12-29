import {fail,text} from './domain.mjs';

function legacyQuestions(source){
 const blocks=source.trim().split(/\n\s*\n/);
 if(blocks.length<1||blocks.length>30)fail(400,'Isi 1–30 soal.');
 return blocks.map((block,i)=>{
  const lines=block.split(/\r?\n/).map(s=>s.trim());
  if(lines.length<6||lines.length>7)fail(400,`Soal ${i+1}: isi pertanyaan, empat pilihan, kunci A–D, dan pembahasan opsional.`);
  const [q,...rest]=lines,o=rest.slice(0,4),letter=rest[4].toUpperCase(),x=rest[5]||'';
  if(!q||q.length>1000||o.some(v=>!v||v.length>500)||!['A','B','C','D'].includes(letter)||x.length>2000)fail(400,`Soal ${i+1} belum lengkap atau terlalu panjang.`);
  return {topic:'Tryout pengajar',q,o,a:[letter.charCodeAt(0)-65],x};
 });
}

export function tryoutQuestions(source){
 if(typeof source==='string')return legacyQuestions(source);
 if(!Array.isArray(source)||source.length<1||source.length>30)fail(400,'Isi 1–30 soal.');
 return source.map((item,index)=>{
  const number=index+1;
  if(!item||typeof item!=='object'||Array.isArray(item))fail(400,`Soal ${number} tidak valid.`);
  const type=item.type;
  if(!['single','multi','boolean','matrix'].includes(type))fail(400,`Pilih jenis soal nomor ${number}.`);
  const topic=text(item.topic||'Umum',`Topik soal ${number}`,120);
  const passage=text(item.passage||'',`Bacaan soal ${number}`,12000,false);
  const q=text(item.q,`Pertanyaan soal ${number}`,1500);
  const x=text(item.x||'',`Pembahasan soal ${number}`,3000,false);
  const image=item.image||'';
  if(typeof image!=='string'||image.length>850000||(image&&!/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(image)))fail(400,`Gambar soal ${number} harus PNG, JPEG, atau WebP dan maksimal 600 KB.`);
  const o=type==='boolean'?['Benar','Salah']:item.o;
  if(!Array.isArray(o)||o.length<2||o.length>10)fail(400,`Soal ${number} memerlukan 2–10 pilihan.`);
  const options=o.map((option,i)=>text(option,`Pilihan ${i+1} soal ${number}`,1000));
  const a=item.a;
  if(type==='matrix'){
   if(!Array.isArray(a)||a.length!==options.length||a.some(n=>n!==0&&n!==1))fail(400,`Tentukan kunci Benar/Salah untuk setiap pernyataan soal ${number}.`);
   return {type,topic,passage,image,q,o:options,a,multi:false,x};
  }
  if(!Array.isArray(a)||!a.length||a.length>(type==='multi'?options.length:1)||new Set(a).size!==a.length||a.some(n=>!Number.isInteger(n)||n<0||n>=options.length))fail(400,`Tentukan kunci jawaban soal ${number}.`);
  return {type,topic,passage,image,q,o:options,a:[...a].sort((a,b)=>a-b),multi:type==='multi',x};
 });
}
