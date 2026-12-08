CREATE TABLE `class_meetings` (
	`id` text PRIMARY KEY NOT NULL,
	`class_id` text NOT NULL,
	`teacher_id` text,
	`date` text NOT NULL,
	`time` text NOT NULL,
	`duration` integer NOT NULL,
	`mode` text NOT NULL,
	`meeting` text DEFAULT '' NOT NULL,
	`location` text DEFAULT '' NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'scheduled' NOT NULL,
	`revision` integer DEFAULT 0 NOT NULL,
	`mutation_id` text DEFAULT '' NOT NULL,
	`created_by` text NOT NULL,
	`created_at` text NOT NULL,
	`closed_at` text,
	FOREIGN KEY (`class_id`) REFERENCES `tutoring_classes`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`teacher_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "meeting_status" CHECK("class_meetings"."status" in ('scheduled','done','cancelled')),
	CONSTRAINT "meeting_duration" CHECK("class_meetings"."duration" between 15 and 240),
	CONSTRAINT "meeting_mode" CHECK("class_meetings"."mode" in ('Daring','Tatap muka'))
);
--> statement-breakpoint
CREATE INDEX `meeting_class_idx` ON `class_meetings` (`class_id`,`date`);--> statement-breakpoint
CREATE INDEX `meeting_teacher_idx` ON `class_meetings` (`teacher_id`,`date`);--> statement-breakpoint
CREATE TABLE `courses` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`sub` text DEFAULT '' NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`icon` text DEFAULT 'book' NOT NULL,
	`color` text DEFAULT '' NOT NULL,
	`topics` text DEFAULT '[]' NOT NULL,
	`active` integer DEFAULT 1 NOT NULL,
	`revision` integer DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `payroll_batches` (
	`id` text PRIMARY KEY NOT NULL,
	`teacher_id` text NOT NULL,
	`period_start` text NOT NULL,
	`period_end` text NOT NULL,
	`due` text NOT NULL,
	`total` integer NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`reference` text DEFAULT '' NOT NULL,
	`method` text DEFAULT '' NOT NULL,
	`paid_on` text,
	`paid_at` text,
	`note` text DEFAULT '' NOT NULL,
	`revision` integer DEFAULT 0 NOT NULL,
	`mutation_id` text DEFAULT '' NOT NULL,
	`created_by` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`teacher_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "payroll_status" CHECK("payroll_batches"."status" in ('draft','paid','void')),
	CONSTRAINT "payroll_total" CHECK("payroll_batches"."total">0),
	CONSTRAINT "payroll_period" CHECK("payroll_batches"."period_start"<="payroll_batches"."period_end")
);
--> statement-breakpoint
CREATE INDEX `payroll_teacher_idx` ON `payroll_batches` (`teacher_id`,`period_start`);--> statement-breakpoint
CREATE TABLE `payroll_items` (
	`batch_id` text NOT NULL,
	`attendance_id` text NOT NULL,
	`fee_rate` integer NOT NULL,
	`voided` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`batch_id`, `attendance_id`),
	FOREIGN KEY (`batch_id`) REFERENCES `payroll_batches`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`attendance_id`) REFERENCES `teaching_attendance`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "payroll_item_rate" CHECK("payroll_items"."fee_rate">0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `one_payroll_per_attendance` ON `payroll_items` (`attendance_id`) WHERE "payroll_items"."voided"=0;--> statement-breakpoint
CREATE TABLE `teaching_attendance` (
	`id` text PRIMARY KEY NOT NULL,
	`meeting_id` text NOT NULL,
	`teacher_id` text NOT NULL,
	`fee_rate` integer NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`review_note` text DEFAULT '' NOT NULL,
	`revision` integer DEFAULT 0 NOT NULL,
	`submitted_at` text NOT NULL,
	`reviewed_by` text,
	`reviewed_at` text,
	FOREIGN KEY (`meeting_id`) REFERENCES `class_meetings`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`teacher_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`reviewed_by`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "teaching_attendance_status" CHECK("teaching_attendance"."status" in ('pending','approved','rejected')),
	CONSTRAINT "teaching_attendance_rate" CHECK("teaching_attendance"."fee_rate">0 and "teaching_attendance"."fee_rate"<=10000000)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `one_teaching_attendance_per_meeting` ON `teaching_attendance` (`meeting_id`);--> statement-breakpoint
CREATE INDEX `teaching_attendance_teacher_idx` ON `teaching_attendance` (`teacher_id`,`status`);--> statement-breakpoint
CREATE TABLE `tutoring_classes` (
	`id` text PRIMARY KEY NOT NULL,
	`course_id` text NOT NULL,
	`teacher_id` text,
	`name` text NOT NULL,
	`kind` text DEFAULT 'private' NOT NULL,
	`capacity` integer DEFAULT 1 NOT NULL,
	`fee_rate` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`revision` integer DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`course_id`) REFERENCES `courses`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`teacher_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "class_kind" CHECK("tutoring_classes"."kind" in ('private','group')),
	CONSTRAINT "class_status" CHECK("tutoring_classes"."status" in ('active','paused')),
	CONSTRAINT "class_capacity" CHECK("tutoring_classes"."capacity" between 1 and 50 and ("tutoring_classes"."kind"<>'private' or "tutoring_classes"."capacity"=1)),
	CONSTRAINT "class_fee" CHECK("tutoring_classes"."fee_rate" between 0 and 10000000)
);
--> statement-breakpoint
CREATE INDEX `class_teacher_idx` ON `tutoring_classes` (`teacher_id`);--> statement-breakpoint
DROP INDEX `student_program_unique`;--> statement-breakpoint
ALTER TABLE `enrollments` ADD `class_id` text REFERENCES tutoring_classes(id);--> statement-breakpoint
ALTER TABLE `enrollments` ADD `cycle` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `enrollments` ADD `closed_at` text;--> statement-breakpoint
ALTER TABLE `enrollments` ADD `renewal_id` text;--> statement-breakpoint
CREATE UNIQUE INDEX `student_class_cycle_unique` ON `enrollments` (`student_id`,`class_id`,`cycle`);--> statement-breakpoint
CREATE UNIQUE INDEX `one_active_class_package` ON `enrollments` (`student_id`,`class_id`) WHERE "enrollments"."status"='active' and "enrollments"."closed_at" is null;--> statement-breakpoint
ALTER TABLE `invoices` ADD `paid_on` text;--> statement-breakpoint
ALTER TABLE `sessions` ADD `class_meeting_id` text REFERENCES class_meetings(id);--> statement-breakpoint
ALTER TABLE `sessions` ADD `closed_at` text;--> statement-breakpoint
ALTER TABLE `sessions` ADD `report_score` integer;--> statement-breakpoint
CREATE UNIQUE INDEX `meeting_package_once` ON `sessions` (`class_meeting_id`,`enrollment_id`);
--> statement-breakpoint
INSERT INTO courses(id,name,sub,description,icon,color,topics,created_at) VALUES('math','Matematika','Kelas 6 SD · Privat','Pahami konsep, taklukkan soal. Belajar matematika dengan cara yang dekat dan menyenangkan.','math','','["Bilangan & operasi hitung","Pecahan dan persentase","Geometri dan pengukuran","Statistika dan peluang"]','2026-12-03T00:00:00.000Z');
--> statement-breakpoint
INSERT INTO courses(id,name,sub,description,icon,color,topics,created_at) VALUES('tahsin','Tahsin Al-Qur’an','Level dasar · Privat','Perbaiki bacaan Al-Qur’an secara bertahap melalui bimbingan makhraj dan tajwid.','quran','mint','["Adab membaca Al-Qur’an","Makharijul huruf","Nun sukun dan tanwin","Latihan bacaan terpandu"]','2026-12-03T00:00:00.000Z');
--> statement-breakpoint
INSERT INTO courses(id,name,sub,description,icon,color,topics,created_at) VALUES('arab','Bahasa Arab','Percakapan · Kelompok','Mulai percakapan sehari-hari dan kenali kosakata Bahasa Arab dengan lebih percaya diri.','language','peach','["Salam dan perkenalan","Keluarga dan rumah","Bilangan dan waktu","Percakapan sehari-hari"]','2026-12-03T00:00:00.000Z');
--> statement-breakpoint
INSERT INTO courses(id,name,sub,description,icon,color,topics,created_at) VALUES('tahfidz','Tahfidz Al-Qur’an','Juz 30 · Privat','Bangun kebiasaan menghafal dan murajaah dengan target yang sesuai kemampuan.','quran','mint','["Rencana hafalan personal","Setoran hafalan","Murajaah terarah","Evaluasi pekanan"]','2026-12-03T00:00:00.000Z');
--> statement-breakpoint
INSERT INTO courses(id,name,sub,description,icon,color,topics,created_at) VALUES('sains','IPA','Kelas 6 SD · Kelompok','Jelajahi sains di sekitar kita melalui konsep sederhana dan latihan yang kontekstual.','spark','purple','["Makhluk hidup","Energi dan perubahannya","Bumi dan tata surya","Latihan penalaran sains"]','2026-12-03T00:00:00.000Z');
--> statement-breakpoint
INSERT INTO courses(id,name,sub,description,icon,color,topics,created_at) VALUES('art','Digital Art','Pemula · Kelompok','Tuangkan ide menjadi karya. Pelajari dasar menggambar digital dari langkah pertama.','art','peach','["Bentuk dan komposisi","Warna dan pencahayaan","Sketsa digital","Proyek ilustrasi"]','2026-12-03T00:00:00.000Z');
--> statement-breakpoint
INSERT INTO tutoring_classes(id,course_id,teacher_id,name,kind,capacity,fee_rate,status,created_at)
SELECT 'legacy-'||e.id,e.program_id,e.teacher_id,c.name||' — '||s.name,'private',1,0,CASE WHEN e.status='active' THEN 'active' ELSE 'paused' END,e.created_at FROM enrollments e JOIN courses c ON c.id=e.program_id JOIN students s ON s.id=e.student_id;
--> statement-breakpoint
UPDATE enrollments SET class_id='legacy-'||id;
--> statement-breakpoint
INSERT INTO class_meetings(id,class_id,teacher_id,date,time,duration,mode,meeting,location,note,status,revision,created_by,created_at,closed_at)
SELECT 'legacy-'||s.id,e.class_id,e.teacher_id,s.date,s.time,s.duration,s.mode,s.meeting,s.location,s.note,s.status,s.revision,s.created_by,s.created_at,s.completed_at FROM sessions s JOIN enrollments e ON e.id=s.enrollment_id;
--> statement-breakpoint
UPDATE sessions SET class_meeting_id='legacy-'||id,closed_at=CASE WHEN status='done' THEN completed_at ELSE NULL END;
--> statement-breakpoint
UPDATE invoices SET paid_on=substr(paid_at,1,10) WHERE status='paid' AND paid_at IS NOT NULL;
--> statement-breakpoint
CREATE TRIGGER enrollment_legacy_class AFTER INSERT ON enrollments WHEN NEW.class_id IS NULL BEGIN
 INSERT INTO tutoring_classes(id,course_id,teacher_id,name,kind,capacity,status,created_at) SELECT 'legacy-'||NEW.id,NEW.program_id,NEW.teacher_id,c.name||' — '||s.name,'private',1,CASE WHEN NEW.status='active' THEN 'active' ELSE 'paused' END,NEW.created_at FROM courses c JOIN students s ON s.id=NEW.student_id WHERE c.id=NEW.program_id;
 UPDATE enrollments SET class_id='legacy-'||NEW.id WHERE id=NEW.id;
END;
--> statement-breakpoint
CREATE TRIGGER enrollment_sync_legacy_class AFTER UPDATE OF teacher_id,status ON enrollments WHEN NEW.class_id='legacy-'||NEW.id AND NEW.closed_at IS NULL BEGIN
 UPDATE tutoring_classes SET teacher_id=NEW.teacher_id,status=CASE WHEN NEW.status='active' THEN 'active' ELSE 'paused' END,revision=revision+1 WHERE id=NEW.class_id;
END;
--> statement-breakpoint
CREATE TRIGGER session_legacy_meeting AFTER INSERT ON sessions WHEN NEW.class_meeting_id IS NULL BEGIN
 INSERT INTO class_meetings(id,class_id,teacher_id,date,time,duration,mode,meeting,location,note,status,revision,created_by,created_at,closed_at) SELECT 'legacy-'||NEW.id,e.class_id,e.teacher_id,NEW.date,NEW.time,NEW.duration,NEW.mode,NEW.meeting,NEW.location,NEW.note,NEW.status,NEW.revision,NEW.created_by,NEW.created_at,NEW.completed_at FROM enrollments e WHERE e.id=NEW.enrollment_id;
 UPDATE sessions SET class_meeting_id='legacy-'||NEW.id WHERE id=NEW.id;
END;
--> statement-breakpoint
CREATE TRIGGER session_sync_legacy_meeting AFTER UPDATE OF date,time,duration,mode,meeting,location,note,status,closed_at ON sessions WHEN NEW.class_meeting_id='legacy-'||NEW.id BEGIN
 UPDATE class_meetings SET date=NEW.date,time=NEW.time,duration=NEW.duration,mode=NEW.mode,meeting=NEW.meeting,location=NEW.location,note=NEW.note,status=NEW.status,closed_at=coalesce(NEW.closed_at,NEW.completed_at),revision=revision+1 WHERE id=NEW.class_meeting_id;
END;
--> statement-breakpoint
CREATE TRIGGER payroll_item_eligibility BEFORE INSERT ON payroll_items WHEN NEW.voided=0 AND NOT EXISTS(
 SELECT 1 FROM teaching_attendance a JOIN class_meetings m ON m.id=a.meeting_id JOIN payroll_batches b ON b.id=NEW.batch_id WHERE a.id=NEW.attendance_id AND a.status='approved' AND b.status='draft' AND a.teacher_id=b.teacher_id AND m.date BETWEEN b.period_start AND b.period_end AND NEW.fee_rate=a.fee_rate
) BEGIN SELECT RAISE(ABORT,'Fee attendance is not eligible'); END;
--> statement-breakpoint
CREATE TRIGGER paid_payroll_immutable BEFORE UPDATE ON payroll_batches WHEN OLD.status='paid' BEGIN SELECT RAISE(ABORT,'Paid payroll is immutable'); END;
--> statement-breakpoint
CREATE TRIGGER approved_fee_immutable BEFORE UPDATE OF fee_rate,teacher_id,meeting_id ON teaching_attendance WHEN OLD.status='approved' OR EXISTS(SELECT 1 FROM payroll_items i WHERE i.attendance_id=OLD.id AND i.voided=0) BEGIN SELECT RAISE(ABORT,'Approved fee is immutable'); END;

--> statement-breakpoint
CREATE TRIGGER class_package_capacity_insert BEFORE INSERT ON enrollments WHEN NEW.class_id IS NOT NULL AND NEW.status='active' AND NEW.closed_at IS NULL BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM tutoring_classes c WHERE c.id=NEW.class_id AND c.course_id=NEW.program_id) THEN RAISE(ABORT,'Package course mismatch') END;
 SELECT CASE WHEN (SELECT count(*) FROM enrollments e WHERE e.class_id=NEW.class_id AND e.status='active' AND e.closed_at IS NULL AND e.id<>NEW.id)>=(SELECT capacity FROM tutoring_classes WHERE id=NEW.class_id) THEN RAISE(ABORT,'Class capacity exceeded') END;
END;

--> statement-breakpoint
CREATE TRIGGER class_package_capacity_update BEFORE UPDATE OF class_id,student_id,status,closed_at ON enrollments WHEN NEW.class_id IS NOT NULL AND NEW.status='active' AND NEW.closed_at IS NULL BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM tutoring_classes c WHERE c.id=NEW.class_id AND c.course_id=NEW.program_id) THEN RAISE(ABORT,'Package course mismatch') END;
 SELECT CASE WHEN (SELECT count(*) FROM enrollments e WHERE e.class_id=NEW.class_id AND e.status='active' AND e.closed_at IS NULL AND e.id<>NEW.id)>=(SELECT capacity FROM tutoring_classes WHERE id=NEW.class_id) THEN RAISE(ABORT,'Class capacity exceeded') END;
END;

--> statement-breakpoint
CREATE TRIGGER meeting_teacher_collision_insert BEFORE INSERT ON class_meetings WHEN NEW.status<>'cancelled' AND NEW.teacher_id IS NOT NULL BEGIN
 SELECT CASE WHEN EXISTS(SELECT 1 FROM class_meetings m WHERE m.id<>NEW.id AND m.teacher_id=NEW.teacher_id AND m.date=NEW.date AND m.status<>'cancelled' AND (CAST(substr(m.time,1,2) AS INTEGER)*60+CAST(substr(m.time,4,2) AS INTEGER))<(CAST(substr(NEW.time,1,2) AS INTEGER)*60+CAST(substr(NEW.time,4,2) AS INTEGER)+NEW.duration) AND (CAST(substr(m.time,1,2) AS INTEGER)*60+CAST(substr(m.time,4,2) AS INTEGER)+m.duration)>(CAST(substr(NEW.time,1,2) AS INTEGER)*60+CAST(substr(NEW.time,4,2) AS INTEGER))) THEN RAISE(ABORT,'Teacher schedule collision') END;
END;

--> statement-breakpoint
CREATE TRIGGER meeting_teacher_collision_update BEFORE UPDATE OF date,time,duration,teacher_id,status ON class_meetings WHEN NEW.status<>'cancelled' AND NEW.teacher_id IS NOT NULL BEGIN
 SELECT CASE WHEN EXISTS(SELECT 1 FROM class_meetings m WHERE m.id<>NEW.id AND m.teacher_id=NEW.teacher_id AND m.date=NEW.date AND m.status<>'cancelled' AND (CAST(substr(m.time,1,2) AS INTEGER)*60+CAST(substr(m.time,4,2) AS INTEGER))<(CAST(substr(NEW.time,1,2) AS INTEGER)*60+CAST(substr(NEW.time,4,2) AS INTEGER)+NEW.duration) AND (CAST(substr(m.time,1,2) AS INTEGER)*60+CAST(substr(m.time,4,2) AS INTEGER)+m.duration)>(CAST(substr(NEW.time,1,2) AS INTEGER)*60+CAST(substr(NEW.time,4,2) AS INTEGER))) THEN RAISE(ABORT,'Teacher schedule collision') END;
END;

--> statement-breakpoint
CREATE TRIGGER meeting_student_guard_insert BEFORE INSERT ON sessions WHEN NEW.status='scheduled' AND NEW.closed_at IS NULL BEGIN
 SELECT CASE WHEN (SELECT count(*) FROM sessions s WHERE s.enrollment_id=NEW.enrollment_id AND s.id<>NEW.id AND (s.status='done' OR (s.status='scheduled' AND s.closed_at IS NULL)))>=(SELECT total FROM enrollments WHERE id=NEW.enrollment_id) THEN RAISE(ABORT,'Package capacity exceeded') END;
 SELECT CASE WHEN EXISTS(SELECT 1 FROM sessions other JOIN enrollments oe ON oe.id=other.enrollment_id JOIN enrollments ne ON ne.id=NEW.enrollment_id WHERE other.id<>NEW.id AND oe.student_id=ne.student_id AND other.date=NEW.date AND other.status<>'cancelled' AND other.closed_at IS NULL AND (CAST(substr(other.time,1,2) AS INTEGER)*60+CAST(substr(other.time,4,2) AS INTEGER))<(CAST(substr(NEW.time,1,2) AS INTEGER)*60+CAST(substr(NEW.time,4,2) AS INTEGER)+NEW.duration) AND (CAST(substr(other.time,1,2) AS INTEGER)*60+CAST(substr(other.time,4,2) AS INTEGER)+other.duration)>(CAST(substr(NEW.time,1,2) AS INTEGER)*60+CAST(substr(NEW.time,4,2) AS INTEGER))) THEN RAISE(ABORT,'Student schedule collision') END;
 SELECT CASE WHEN NEW.class_meeting_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM class_meetings m JOIN enrollments e ON e.id=NEW.enrollment_id WHERE m.id=NEW.class_meeting_id AND m.class_id=e.class_id) THEN RAISE(ABORT,'Meeting package mismatch') END;
END;

--> statement-breakpoint
CREATE TRIGGER meeting_student_guard_update BEFORE UPDATE OF date,time,duration,status,closed_at,class_meeting_id ON sessions WHEN NEW.status='scheduled' AND NEW.closed_at IS NULL BEGIN
 SELECT CASE WHEN (SELECT count(*) FROM sessions s WHERE s.enrollment_id=NEW.enrollment_id AND s.id<>NEW.id AND (s.status='done' OR (s.status='scheduled' AND s.closed_at IS NULL)))>=(SELECT total FROM enrollments WHERE id=NEW.enrollment_id) THEN RAISE(ABORT,'Package capacity exceeded') END;
 SELECT CASE WHEN EXISTS(SELECT 1 FROM sessions other JOIN enrollments oe ON oe.id=other.enrollment_id JOIN enrollments ne ON ne.id=NEW.enrollment_id WHERE other.id<>NEW.id AND oe.student_id=ne.student_id AND other.date=NEW.date AND other.status<>'cancelled' AND other.closed_at IS NULL AND (CAST(substr(other.time,1,2) AS INTEGER)*60+CAST(substr(other.time,4,2) AS INTEGER))<(CAST(substr(NEW.time,1,2) AS INTEGER)*60+CAST(substr(NEW.time,4,2) AS INTEGER)+NEW.duration) AND (CAST(substr(other.time,1,2) AS INTEGER)*60+CAST(substr(other.time,4,2) AS INTEGER)+other.duration)>(CAST(substr(NEW.time,1,2) AS INTEGER)*60+CAST(substr(NEW.time,4,2) AS INTEGER))) THEN RAISE(ABORT,'Student schedule collision') END;
 SELECT CASE WHEN NEW.class_meeting_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM class_meetings m JOIN enrollments e ON e.id=NEW.enrollment_id WHERE m.id=NEW.class_meeting_id AND m.class_id=e.class_id) THEN RAISE(ABORT,'Meeting package mismatch') END;
END;
