'use client';

import {Menu} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Sheet,SheetClose,SheetContent,SheetHeader,SheetTitle,SheetTrigger} from '@/components/ui/sheet';
import {Accordion,AccordionContent,AccordionItem,AccordionTrigger} from '@/components/ui/accordion';

const links=[['Program','#program'],['Cerita orang tua','#orang-tua'],['Tentang','#tentang'],['FAQ','#faq']];

export function MobileMenu(){return <Sheet><SheetTrigger asChild><Button variant="outline" size="icon" className="md:hidden border-blue-100 text-slate-800" aria-label="Buka menu"><Menu className="size-5"/></Button></SheetTrigger><SheetContent side="right" className="w-[min(20rem,85vw)] bg-white text-slate-900"><SheetHeader><SheetTitle>Jelajahi Abdiajar</SheetTitle></SheetHeader><nav className="flex flex-col gap-1 px-4" aria-label="Navigasi mobile">{links.map(([label,href])=><SheetClose asChild key={href}><a href={href} className="rounded-lg px-3 py-3 text-sm font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-700">{label}</a></SheetClose>)}</nav><div className="mt-auto border-t border-slate-100 p-4"><SheetClose asChild><a href="/admin" className="block rounded-lg border border-blue-100 px-4 py-3 text-center text-sm font-semibold text-blue-700">Masuk ruang belajar</a></SheetClose></div></SheetContent></Sheet>}

const questions=[
 {question:'Bagaimana cara mendaftar dan mengikuti kelas trial?',answer:'Hubungi admin melalui WhatsApp. Ceritakan jenjang dan kebutuhan belajar anak; admin akan menjelaskan pilihan program serta ketersediaan kelas trial.'},
 {question:'Apakah kelas dilakukan secara online atau tatap muka?',answer:'Pilihan online dan tatap muka dapat dikonsultasikan dengan admin. Ketersediaannya mengikuti program, lokasi, dan jadwal pengajar.'},
 {question:'Bagaimana sistem laporan perkembangan belajar anak?',answer:'Pengajar dapat mencatat materi dan perkembangan setelah pertemuan. Catatan yang tersedia dapat dilihat melalui akun belajar siswa.'},
 {question:'Apakah waktu bisa disesuaikan?',answer:'Untuk kelas privat, waktu bisa disesuaikan dengan ketersediaan siswa. Untuk kelas kelompok kecil, waktu mengikuti jadwal yang sudah ditentukan.'}
];

export function LandingFaq(){return <Accordion type="single" collapsible className="w-full rounded-2xl border border-blue-100 bg-white px-4 sm:px-6">{questions.map((item,index)=><AccordionItem value={`faq-${index}`} key={item.question} className="border-slate-200"><AccordionTrigger className="py-5 text-left text-sm font-semibold leading-relaxed text-slate-900 hover:no-underline sm:text-base">{item.question}</AccordionTrigger><AccordionContent className="pr-5 text-sm leading-7 text-slate-600">{item.answer}</AccordionContent></AccordionItem>)}</Accordion>}
