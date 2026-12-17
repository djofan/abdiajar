ALTER TABLE tutoring_classes ADD COLUMN meeting_total INTEGER;
ALTER TABLE tutoring_classes ADD COLUMN plan_token TEXT NOT NULL DEFAULT '';
UPDATE tutoring_classes SET meeting_total=max(1,coalesce((SELECT max(total) FROM enrollments e WHERE e.class_id=tutoring_classes.id AND e.closed_at IS NULL),0),(SELECT count(*) FROM class_meetings x WHERE x.class_id=tutoring_classes.id));
UPDATE enrollments SET total=(SELECT meeting_total FROM tutoring_classes c WHERE c.id=enrollments.class_id) WHERE closed_at IS NULL AND class_id IN (SELECT id FROM tutoring_classes WHERE kind='group');
