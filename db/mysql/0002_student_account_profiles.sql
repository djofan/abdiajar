-- Add profiles only for active student accounts that have no existing profile.
INSERT INTO students(id,name,grade,student_email,created_at)
SELECT CONCAT('account-',m.id),m.name,'Belum diisi',m.email,m.created_at
FROM members m WHERE m.role='student' AND m.active=1
AND NOT EXISTS(SELECT 1 FROM students s WHERE lower(s.student_email)=lower(m.email));
