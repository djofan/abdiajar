INSERT INTO sessions(id,enrollment_id,class_meeting_id,date,time,duration,mode,meeting,location,note,created_by,created_at)
SELECT UUID(),e.id,x.id,x.date,x.time,x.duration,x.mode,x.meeting,x.location,x.note,x.created_by,DATE_FORMAT(UTC_TIMESTAMP(),'%Y-%m-%dT%H:%i:%sZ')
FROM enrollments e JOIN tutoring_classes c ON c.id=e.class_id JOIN class_meetings x ON x.class_id=c.id
WHERE c.kind='group' AND e.status='active' AND e.closed_at IS NULL AND x.status='scheduled' AND (x.date>DATE_FORMAT(DATE_ADD(UTC_TIMESTAMP(),INTERVAL 7 HOUR),'%Y-%m-%d') OR (x.date=DATE_FORMAT(DATE_ADD(UTC_TIMESTAMP(),INTERVAL 7 HOUR),'%Y-%m-%d') AND x.time>DATE_FORMAT(DATE_ADD(UTC_TIMESTAMP(),INTERVAL 7 HOUR),'%H:%i')))
AND NOT EXISTS(SELECT 1 FROM sessions s WHERE s.enrollment_id=e.id AND s.class_meeting_id=x.id);
