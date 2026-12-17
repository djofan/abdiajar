'use client';
import {useEffect} from 'react';
export default function LegacyEntry(){useEffect(()=>{const route=location.hash.slice(1).split('/')[0];if(location.hash.startsWith('#aktifkan=')||new URLSearchParams(location.search).get('source')==='pwa'||['ringkasan','murid','kursus','pertemuan','fee','akses','jadwal','kelas','laporan','absensi','tryout','ujian','hasil','profil','materi','perkembangan','pengaturan','pembayaran'].includes(route))location.replace('/admin'+location.search+location.hash);},[]);return null;}
