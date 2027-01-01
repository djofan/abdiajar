'use client';
import { useEffect, useState } from 'react';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { BookOpen, ClipboardList, CreditCard, Home, LockKeyhole, Wallet, X } from 'lucide-react';

function AdminMobileSheet(){
 const [open,setOpen]=useState(false);
 useEffect(()=>{
  const show=()=>setOpen(true),hide=()=>setOpen(false);
  window.addEventListener('abdiajar:admin-menu-open',show);
  window.addEventListener('hashchange',hide);
  return ()=>{window.removeEventListener('abdiajar:admin-menu-open',show);window.removeEventListener('hashchange',hide);};
 },[]);
 const items=[['ringkasan','Beranda',Home],['kursus','Kelas',BookOpen],['pertemuan','Laporan Absensi',ClipboardList],['fee','Fee Pengajar',Wallet],['pembayaran','Pembayaran Siswa',CreditCard],['tryout','Tryout',BookOpen],['akses','Akses Akun',LockKeyhole]] as const;
 return <Sheet open={open} onOpenChange={setOpen}><SheetContent side="left" showCloseButton={false} className="abdiajar-admin-sheet w-[min(85vw,320px)] max-w-[320px] gap-0 p-0 sm:max-w-[320px]"><SheetHeader className="flex-row items-center justify-between border-b px-5 py-4"><SheetTitle className="flex items-center gap-2 text-lg font-bold"><img src="/logo-original.png" alt="Abdiajar" className="h-8 w-auto"/></SheetTitle><button type="button" onClick={()=>setOpen(false)} aria-label="Tutup menu" className="rounded-md p-2 text-slate-500 focus-visible:outline-2 focus-visible:outline-blue-500"><X className="size-5"/></button></SheetHeader><nav aria-label="Navigasi admin" className="grid gap-1 overflow-y-auto p-3">{items.map(([id,label,Icon])=><a key={id} href={'#'+id} onClick={()=>setOpen(false)} className="flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium text-slate-700 hover:bg-blue-50 hover:text-blue-700 focus-visible:outline-2 focus-visible:outline-blue-500"><Icon className="size-5 shrink-0"/>{label}</a>)}</nav></SheetContent></Sheet>;
}
export default function Portal(){
 useEffect(()=>{if(document.getElementById('abdiajar-portal-script'))return;const script=document.createElement('script');script.id='abdiajar-portal-script';script.type='module';script.src='/portal.js';script.onerror=()=>{const el=document.getElementById('app');if(el)el.innerHTML='<div class="boot-screen"><h1>Aplikasi belum berhasil dimuat</h1><p>Periksa koneksi Anda lalu muat ulang halaman.</p><button onclick="location.reload()">Muat ulang</button></div>';};document.body.appendChild(script);},[]);
 return <><a className="skip-link" href="#main">Langsung ke konten</a><div id="app"><div className="boot-screen"><img src="/logo-original.png" alt="Abdiajar" width="180"/><p>Menyiapkan ruang belajarmu…</p></div></div><div id="modal-root"/><div id="toast" role="status" aria-live="polite"/><AdminMobileSheet/></>;
}
