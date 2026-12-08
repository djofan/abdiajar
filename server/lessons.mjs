import {choice,text,fail,wibTimestamp,integer} from './domain.mjs';

export const presentStatuses=['present','late'];
export function attendanceInput(body,session,now=Date.now()){
 const status=choice(body.attendance,['present','late','excused','sick','absent'],'Kehadiran');
 const note=text(body.attendanceNote||'','Catatan absensi',1000,!presentStatuses.includes(status));
 const start=wibTimestamp(session.date,session.time),end=start+session.duration*60000;
 if(session.status==='cancelled')fail(409,'Sesi dibatalkan. Absensi tidak dapat diubah.');
 if(presentStatuses.includes(status)&&start>now)fail(409,'Kehadiran baru dapat dicatat setelah sesi dimulai.');
 if(status==='absent'&&end>now)fail(409,'Tanpa keterangan baru dapat dicatat setelah sesi berakhir.');
 if(session.status==='done'&&!presentStatuses.includes(status))fail(409,'Sesi yang sudah selesai harus memiliki status hadir atau terlambat.');
 return {status,note};
}

export function lessonReportInput(body,session){
 const score=body.score===undefined?(session.report_score??null):body.score===null||body.score===''?null:integer(body.score,'Nilai evaluasi',0,100);
 const structured=['topic','progress','homework','nextPlan'].some(key=>body[key]!==undefined);
 if(!structured){const journal=text(body.journal,'Catatan belajar',3000);return {score,journal,topic:session.report_topic||'',progress:journal,homework:session.report_homework||'',next:session.report_next||''};}
 const topic=text(body.topic,'Materi yang dipelajari',1000),progress=text(body.progress,'Perkembangan siswa',3000),homework=text(body.homework||'','Latihan mandiri',1500,false),next=text(body.nextPlan||'','Rencana sesi berikutnya',1500,false);
 const journal=[`Materi: ${topic}`,`Perkembangan: ${progress}`,homework?`Latihan mandiri: ${homework}`:'',next?`Sesi berikutnya: ${next}`:''].filter(Boolean).join('\n\n');
 return {topic,progress,homework,next,journal,score};
}
