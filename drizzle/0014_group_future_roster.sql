INSERT INTO sessions(id,enrollment_id,class_meeting_id,date,time,duration,mode,meeting,location,note,created_by,created_at)
SELECT lower(hex(randomblob(16))),e.id,x.id,x.date,x.time,x.duration,x.mode,x.meeting,x.location,x.note,x.created_by,strftime('%Y-%m-%dT%H:%M:%fZ','now')
FROM enrollments e JOIN tutoring_classes c ON c.id=e.class_id JOIN class_meetings x ON x.class_id=c.id
WHERE c.kind='group' AND e.status='active' AND e.closed_at IS NULL AND x.status='scheduled' AND (x.date>date('now','+7 hours') OR (x.date=date('now','+7 hours') AND x.time>strftime('%H:%M','now','+7 hours')))
AND NOT EXISTS(SELECT 1 FROM sessions s WHERE s.enrollment_id=e.id AND s.class_meeting_id=x.id);
