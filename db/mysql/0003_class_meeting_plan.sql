ALTER TABLE tutoring_classes ADD COLUMN meeting_total INT NULL, ADD COLUMN plan_token VARCHAR(40) NOT NULL DEFAULT '';
--> statement-breakpoint
UPDATE tutoring_classes SET meeting_total=GREATEST(1,COALESCE((SELECT MAX(total) FROM enrollments e WHERE e.class_id=tutoring_classes.id AND e.closed_at IS NULL),0),(SELECT COUNT(*) FROM class_meetings x WHERE x.class_id=tutoring_classes.id));
--> statement-breakpoint
UPDATE enrollments e JOIN tutoring_classes c ON c.id=e.class_id SET e.total=c.meeting_total WHERE e.closed_at IS NULL AND c.kind='group';
