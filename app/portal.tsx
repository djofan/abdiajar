'use client';
import { useEffect } from 'react';
export default function Portal(){
 useEffect(()=>{if(document.getElementById('abdiajar-portal-script'))return;const script=document.createElement('script');script.id='abdiajar-portal-script';script.type='module';script.src='/portal.js';script.onerror=()=>{const el=document.getElementById('app');if(el)el.innerHTML='<div class="boot-screen"><h1>Aplikasi belum berhasil dimuat</h1><p>Periksa koneksi Anda lalu muat ulang halaman.</p><button onclick="location.reload()">Muat ulang</button></div>';};document.body.appendChild(script);},[]);
 return <><a className="skip-link" href="#main">Langsung ke konten</a><div id="app"><div className="boot-screen"><img src="/logo-original.png" alt="Abdiajar" width="180"/><p>Menyiapkan ruang belajarmu…</p></div></div><div id="modal-root"/><div id="toast" role="status" aria-live="polite"/></>;
}
