import type {ReactNode} from 'react';

export type LearningIconName = 'kelas' | 'pertemuan' | 'laporan' | 'progres' | 'matematika' | 'ipa' | 'bahasa' | 'tahsin' | 'tahfidz' | 'seni';

const drawings: Record<LearningIconName, ReactNode> = {
 kelas: <><path d="M5 4.5h11a2 2 0 0 1 2 2V20H7a2 2 0 0 1-2-2V4.5Z"/><path d="M8 4.5v15M11 9h4m-4 4h4m-4 4h3"/><path d="M18 7h2v4h-2"/></>,
 pertemuan: <><rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M7.5 3.5v3M16.5 3.5v3M3.5 9.5h17M8 14h3m2 0h3m-8 3h3"/></>,
 laporan: <><path d="M6 3.5h9l3 3V20H6a2 2 0 0 1-2-2V5.5a2 2 0 0 1 2-2Z"/><path d="M15 3.5v3h3M8 10h6m-6 3h8m-8 4 2-2 2 1 3-2"/></>,
 progres: <><path d="M4 19.5h16M6 16v-3m5 3V9m5 7V6"/><circle cx="6" cy="11" r="1"/><circle cx="11" cy="7" r="1"/><circle cx="16" cy="4" r="1"/></>,
 matematika: <><rect x="3.5" y="3.5" width="17" height="17" rx="3"/><path d="M7 9h5m-2.5-2.5v5M15 8h3m-3 7 3 3m0-3-3 3"/></>,
 ipa: <><path d="M9 3.5h6m-4.5 0v7L5.5 18a1.7 1.7 0 0 0 1.5 2.5h10a1.7 1.7 0 0 0 1.5-2.5l-5-7.5v-7"/><path d="M8 16h8m-5-3h2"/></>,
 bahasa: <><path d="M4 5h11M9.5 3.5V5c0 5-2.5 8.5-5.5 11m2-7c1 3 3.5 5.5 6 7"/><path d="m14 20 3-9 3 9m-5-3h4"/></>,
 tahsin: <><path d="M12 6c-2.5-1.5-5.5-2-8-1.5V19c3 0 5.5.5 8 2 2.5-1.5 5-2 8-2V4.5c-2.5-.5-5.5 0-8 1.5Zm0 0v15"/><path d="M6.5 9h3m-3 3h3m5-3h3m-3 3h3"/></>,
 tahfidz: <><path d="M6 5h11a2 2 0 0 1 2 2v12H8a3 3 0 0 1-3-3V7a2 2 0 0 1 1-2Z"/><path d="M5 16c0-1.5 1-2 3-2h11M9 5v6l2-1.5 2 1.5V5"/></>,
 seni: <><path d="M12 3.5a8.5 8.5 0 1 0 0 17h2a2 2 0 0 0 0-4h-.5a2 2 0 0 1 0-4H16a4.5 4.5 0 0 0 0-9H12Z"/><circle cx="7.5" cy="9" r=".8"/><circle cx="11" cy="6.5" r=".8"/><circle cx="7.5" cy="14" r=".8"/></>,
};

export function LearningIcon({name,size=24,className=''}:{name:LearningIconName,size?:number,className?:string}){
 return <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{drawings[name]}</svg>;
}
