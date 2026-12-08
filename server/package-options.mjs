import {fail,integer} from './domain.mjs';

export const DEFAULT_PACKAGE_SIZES=Object.freeze([4,8,12]);

export function validatePackageSizes(value){
 if(!Array.isArray(value)||value.length>20)fail(400,'Pilih maksimal 20 pilihan paket pertemuan.');
 const sizes=value.map(size=>integer(size,'Jumlah pertemuan paket',1,200));
 if(new Set(sizes).size!==sizes.length)fail(400,'Pilihan jumlah pertemuan tidak boleh berulang.');
 return sizes.sort((a,b)=>a-b);
}

export function readPackageSizes(value){
 return value==null?[...DEFAULT_PACKAGE_SIZES]:validatePackageSizes(typeof value==='string'?JSON.parse(value):value);
}

export function classPackageSizes(row){return readPackageSizes(row.package_sizes??row.course_package_sizes);}

export function resolvePackageTotal(body,sizes){
 if(body.packageChoice!==undefined&&body.packageChoice!=='custom'){
  if(!/^[1-9]\d{0,2}$/.test(String(body.packageChoice)))fail(400,'Pilih paket pertemuan yang tersedia atau Custom.');
  const selected=integer(Number(body.packageChoice),'Paket pertemuan',1,200);
  if(!sizes.includes(selected))fail(409,'Pilihan paket kelas sudah berubah. Muat ulang atau pilih Custom.','package_choice_changed');
  return selected;
 }
 return integer(body.total,'Jumlah pertemuan',1,200);
}
