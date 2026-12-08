ALTER TABLE `class_meetings` ADD `scheduled_teacher_id` text REFERENCES members(id);--> statement-breakpoint
ALTER TABLE `class_meetings` ADD `fee_override` integer;--> statement-breakpoint
ALTER TABLE `class_meetings` ADD `substitution_note` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `class_meetings` ADD `assigned_by` text REFERENCES members(id);--> statement-breakpoint
ALTER TABLE `class_meetings` ADD `assigned_at` text;
--> statement-breakpoint
UPDATE class_meetings SET scheduled_teacher_id=teacher_id WHERE scheduled_teacher_id IS NULL;
--> statement-breakpoint
CREATE TRIGGER meeting_initial_teacher AFTER INSERT ON class_meetings WHEN NEW.scheduled_teacher_id IS NULL BEGIN
 UPDATE class_meetings SET scheduled_teacher_id=NEW.teacher_id WHERE id=NEW.id;
END;
--> statement-breakpoint
CREATE TRIGGER meeting_initial_teacher_immutable BEFORE UPDATE OF scheduled_teacher_id ON class_meetings WHEN OLD.scheduled_teacher_id IS NOT NULL AND NEW.scheduled_teacher_id IS NOT OLD.scheduled_teacher_id BEGIN
 SELECT RAISE(ABORT,'Scheduled teacher is immutable');
END;
--> statement-breakpoint
CREATE TRIGGER claimed_meeting_assignment_immutable BEFORE UPDATE OF teacher_id,fee_override,date,time,duration,class_id ON class_meetings WHEN EXISTS(SELECT 1 FROM teaching_attendance a WHERE a.meeting_id=OLD.id) AND (NEW.teacher_id IS NOT OLD.teacher_id OR NEW.fee_override IS NOT OLD.fee_override OR NEW.date<>OLD.date OR NEW.time<>OLD.time OR NEW.duration<>OLD.duration OR NEW.class_id<>OLD.class_id) BEGIN
 SELECT RAISE(ABORT,'Claimed meeting assignment is immutable');
END;
--> statement-breakpoint
CREATE TRIGGER teaching_actual_teacher_insert BEFORE INSERT ON teaching_attendance WHEN NOT EXISTS(SELECT 1 FROM class_meetings m WHERE m.id=NEW.meeting_id AND m.teacher_id=NEW.teacher_id) BEGIN
 SELECT RAISE(ABORT,'Fee attendance is not eligible');
END;
--> statement-breakpoint
CREATE TRIGGER teaching_actual_teacher_update BEFORE UPDATE OF teacher_id,meeting_id ON teaching_attendance WHEN NOT EXISTS(SELECT 1 FROM class_meetings m WHERE m.id=NEW.meeting_id AND m.teacher_id=NEW.teacher_id) BEGIN
 SELECT RAISE(ABORT,'Fee attendance is not eligible');
END;
