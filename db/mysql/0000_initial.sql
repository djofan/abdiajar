-- MySQL 8.0.19+ baseline for Abdiajar through SQLite migration 0010.
-- Add future migrations separately; never edit an applied migration.
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `students` (
	`id` VARCHAR(100) PRIMARY KEY NOT NULL,
	`name` VARCHAR(255) NOT NULL,
	`grade` VARCHAR(255) NOT NULL,
	`school` VARCHAR(255) DEFAULT '' NOT NULL,
	`student_email` VARCHAR(254),
	`parent_email` VARCHAR(254),
	`active` BIGINT DEFAULT 1 NOT NULL,
	`goal` BIGINT DEFAULT 4 NOT NULL,
	`revision` BIGINT DEFAULT 0 NOT NULL,
	`created_at` VARCHAR(40) NOT NULL,
	CONSTRAINT `student_goal` CHECK(`goal` between 1 and 14)
,
 `active_student_email` VARCHAR(254) GENERATED ALWAYS AS (CASE WHEN `active`=1 AND `student_email`<>'' THEN LOWER(`student_email`) ELSE NULL END) STORED,
 UNIQUE KEY `student_active_email_unique` (`active_student_email`),
 KEY `student_email_idx` (`student_email`),
 KEY `parent_email_idx` (`parent_email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `attempts` (
	`id` VARCHAR(100) PRIMARY KEY NOT NULL,
	`user_id` VARCHAR(100) NOT NULL,
	`student_id` VARCHAR(100) NOT NULL,
	`type` VARCHAR(255) NOT NULL,
	`status` VARCHAR(255) DEFAULT 'active' NOT NULL,
	`started` BIGINT NOT NULL,
	`deadline` BIGINT NOT NULL,
	`answers` LONGTEXT DEFAULT ('{}') NOT NULL,
	`flags` LONGTEXT DEFAULT ('[]') NOT NULL,
	`current` BIGINT DEFAULT 0 NOT NULL,
	`correct` BIGINT,
	`score` BIGINT,
	`submitted` BIGINT,
	`revision` BIGINT DEFAULT 0 NOT NULL, `questions_json` LONGTEXT DEFAULT ('[]') NOT NULL,
	FOREIGN KEY (`student_id`) REFERENCES `students`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT `attempt_status` CHECK(`status` in ('active','submitted'))
,
 `active_user_id` VARCHAR(100) GENERATED ALWAYS AS (CASE WHEN `status`='active' THEN `user_id` ELSE NULL END) STORED,
 UNIQUE KEY `one_active_attempt` (`active_user_id`),
 KEY `attempt_student_idx` (`student_id`,`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `members` (
	`id` VARCHAR(100) PRIMARY KEY NOT NULL,
	`user_id` VARCHAR(100),
	`email` VARCHAR(254) NOT NULL,
	`name` VARCHAR(255) NOT NULL,
	`role` VARCHAR(255) NOT NULL,
	`active` BIGINT DEFAULT 1 NOT NULL,
	`created_at` VARCHAR(40) NOT NULL,
	CONSTRAINT `member_role` CHECK(`role` in ('admin','teacher','student','parent'))
,
 UNIQUE KEY `members_user_id_unique` (`user_id`),
 UNIQUE KEY `members_email_unique` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `audit_log` (
	`id` VARCHAR(100) PRIMARY KEY NOT NULL,
	`member_id` VARCHAR(100) NOT NULL,
	`action` VARCHAR(255) NOT NULL,
	`entity_id` VARCHAR(100) NOT NULL,
	`description` LONGTEXT NOT NULL,
	`created_at` VARCHAR(40) NOT NULL,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `enrollments` (
	`id` VARCHAR(100) PRIMARY KEY NOT NULL,
	`student_id` VARCHAR(100) NOT NULL,
	`program_id` VARCHAR(100) NOT NULL,
	`teacher_id` VARCHAR(100),
	`total` BIGINT DEFAULT 8 NOT NULL,
	`rate` BIGINT DEFAULT 0 NOT NULL,
	`status` VARCHAR(255) DEFAULT 'requested' NOT NULL,
	`revision` BIGINT DEFAULT 0 NOT NULL,
	`created_at` VARCHAR(40) NOT NULL, `class_id` VARCHAR(100) REFERENCES tutoring_classes(id), `cycle` BIGINT DEFAULT 1 NOT NULL, `closed_at` VARCHAR(40), `renewal_id` VARCHAR(100),
	FOREIGN KEY (`student_id`) REFERENCES `students`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`teacher_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT `enrollment_status` CHECK(`status` in ('requested','active','paused')),
	CONSTRAINT `enrollment_amounts` CHECK(`total` between 1 and 200 and `rate` between 0 and 10000000)
,
 `active_class_id` VARCHAR(100) GENERATED ALWAYS AS (CASE WHEN `status`='active' AND `closed_at` IS NULL THEN `class_id` ELSE NULL END) STORED,
 UNIQUE KEY `one_active_class_package` (`student_id`,`active_class_id`),
 KEY `teacher_enrollment_idx` (`teacher_id`),
 UNIQUE KEY `student_class_cycle_unique` (`student_id`,`class_id`,`cycle`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `invoices` (
	`id` VARCHAR(100) PRIMARY KEY NOT NULL,
	`number` VARCHAR(255) NOT NULL,
	`enrollment_id` VARCHAR(100) NOT NULL,
	`title` VARCHAR(255) NOT NULL,
	`quantity` BIGINT NOT NULL,
	`rate` BIGINT NOT NULL,
	`amount` BIGINT NOT NULL,
	`due` VARCHAR(10) NOT NULL,
	`period` VARCHAR(255) NOT NULL,
	`status` VARCHAR(255) DEFAULT 'unpaid' NOT NULL,
	`reference` VARCHAR(255) DEFAULT '' NOT NULL,
	`method` VARCHAR(255) DEFAULT '' NOT NULL,
	`note` LONGTEXT DEFAULT ('') NOT NULL,
	`revision` BIGINT DEFAULT 0 NOT NULL,
	`created_by` VARCHAR(100) NOT NULL,
	`created_at` VARCHAR(40) NOT NULL,
	`paid_at` VARCHAR(40), `paid_on` VARCHAR(10),
	FOREIGN KEY (`enrollment_id`) REFERENCES `enrollments`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT `invoice_status` CHECK(`status` in ('unpaid','pending','paid','void')),
	CONSTRAINT `invoice_total` CHECK(`quantity` between 1 and 200 and `rate`>0 and `amount`=`quantity`*`rate`)
,
 UNIQUE KEY `invoices_number_unique` (`number`),
 KEY `invoice_enrollment_idx` (`enrollment_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `material_reads` (
	`user_id` VARCHAR(100) NOT NULL,
	`material_id` VARCHAR(100) NOT NULL,
	`created_at` VARCHAR(40) NOT NULL,
	PRIMARY KEY(`user_id`, `material_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `payment_orders` (
	`id` VARCHAR(100) PRIMARY KEY NOT NULL,
	`invoice_id` VARCHAR(100) NOT NULL,
	`order_id` VARCHAR(100) NOT NULL,
	`amount` BIGINT NOT NULL,
	`url` VARCHAR(255) DEFAULT '' NOT NULL,
	`status` VARCHAR(255) NOT NULL,
	`production` BIGINT DEFAULT 0 NOT NULL,
	`created_at` VARCHAR(40) NOT NULL,
	FOREIGN KEY (`invoice_id`) REFERENCES `invoices`(`id`) ON UPDATE no action ON DELETE no action
,
 `open_invoice_id` VARCHAR(100) GENERATED ALWAYS AS (CASE WHEN `status` IN ('creating','pending') THEN `invoice_id` ELSE NULL END) STORED,
 UNIQUE KEY `one_open_order` (`open_invoice_id`),
 UNIQUE KEY `payment_orders_order_id_unique` (`order_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `sessions` (
	`id` VARCHAR(100) PRIMARY KEY NOT NULL,
	`enrollment_id` VARCHAR(100) NOT NULL,
	`date` VARCHAR(10) NOT NULL,
	`time` VARCHAR(5) NOT NULL,
	`duration` BIGINT NOT NULL,
	`mode` VARCHAR(255) NOT NULL,
	`meeting` LONGTEXT DEFAULT ('') NOT NULL,
	`location` LONGTEXT DEFAULT ('') NOT NULL,
	`note` LONGTEXT DEFAULT ('') NOT NULL,
	`journal` LONGTEXT DEFAULT ('') NOT NULL,
	`status` VARCHAR(255) DEFAULT 'scheduled' NOT NULL,
	`revision` BIGINT DEFAULT 0 NOT NULL,
	`created_by` VARCHAR(100) NOT NULL,
	`created_at` VARCHAR(40) NOT NULL,
	`completed_at` VARCHAR(40), `attendance` VARCHAR(255) DEFAULT 'unrecorded' NOT NULL, `attendance_note` LONGTEXT DEFAULT ('') NOT NULL, `attendance_at` VARCHAR(40), `attendance_by` VARCHAR(100) REFERENCES members(id), `report_topic` LONGTEXT DEFAULT ('') NOT NULL, `report_progress` LONGTEXT DEFAULT ('') NOT NULL, `report_homework` LONGTEXT DEFAULT ('') NOT NULL, `report_next` LONGTEXT DEFAULT ('') NOT NULL, `report_at` VARCHAR(40), `report_by` VARCHAR(100) REFERENCES members(id), `class_meeting_id` VARCHAR(100) REFERENCES class_meetings(id), `closed_at` VARCHAR(40), `report_score` BIGINT,
	FOREIGN KEY (`enrollment_id`) REFERENCES `enrollments`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT `session_status` CHECK(`status` in ('scheduled','done','cancelled')),
	CONSTRAINT `session_duration` CHECK(`duration` between 15 and 240),
	CONSTRAINT `session_mode` CHECK(`mode` in ('Daring','Tatap muka'))
,
 KEY `session_schedule_idx` (`date`,`time`),
 KEY `session_enrollment_idx` (`enrollment_id`),
 UNIQUE KEY `meeting_package_once` (`class_meeting_id`,`enrollment_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `schedule_requests` (
	`id` VARCHAR(100) PRIMARY KEY NOT NULL,
	`enrollment_id` VARCHAR(100) NOT NULL,
	`session_id` VARCHAR(100),
	`session_revision` BIGINT,
	`date` VARCHAR(10) NOT NULL,
	`time` VARCHAR(5) NOT NULL,
	`duration` BIGINT NOT NULL,
	`mode` VARCHAR(255) NOT NULL,
	`reason` LONGTEXT NOT NULL,
	`status` VARCHAR(255) DEFAULT 'pending' NOT NULL,
	`created_by` VARCHAR(100) NOT NULL,
	`resolved_by` VARCHAR(100),
	`created_at` VARCHAR(40) NOT NULL,
	`resolved_at` VARCHAR(40),
	FOREIGN KEY (`enrollment_id`) REFERENCES `enrollments`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`session_id`) REFERENCES `sessions`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`resolved_by`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT `request_status` CHECK(`status` in ('pending','approved','rejected','withdrawn'))
,
 `pending_session_id` VARCHAR(100) GENERATED ALWAYS AS (CASE WHEN `status`='pending' THEN `session_id` ELSE NULL END) STORED,
 UNIQUE KEY `one_pending_reschedule` (`pending_session_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `settings` (
	`id` VARCHAR(100) PRIMARY KEY NOT NULL,
	`name` VARCHAR(255) DEFAULT 'Abdiajar' NOT NULL,
	`payment_instructions` LONGTEXT DEFAULT ('') NOT NULL,
	`support_url` LONGTEXT DEFAULT ('https://abdiajar.framer.ai/') NOT NULL,
	`revision` BIGINT DEFAULT 0 NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `auth_bootstrap_uses` (
	`token_hash` VARCHAR(64) PRIMARY KEY NOT NULL,
	`member_id` VARCHAR(100) NOT NULL,
	`consume_nonce` VARCHAR(255) NOT NULL,
	`used_at` BIGINT NOT NULL,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `auth_credentials` (
	`member_id` VARCHAR(100) PRIMARY KEY NOT NULL,
	`password_hash` VARCHAR(255) NOT NULL,
	`version` BIGINT DEFAULT 1 NOT NULL,
	`updated_at` BIGINT NOT NULL,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `auth_rate_limits` (
	`key` VARCHAR(64) PRIMARY KEY NOT NULL,
	`window_start` BIGINT NOT NULL,
	`count` BIGINT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `auth_sessions` (
	`token_hash` VARCHAR(64) PRIMARY KEY NOT NULL,
	`member_id` VARCHAR(100) NOT NULL,
	`credential_version` BIGINT NOT NULL,
	`created_at` BIGINT NOT NULL,
	`expires_at` BIGINT NOT NULL,
	`last_seen_at` BIGINT NOT NULL,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action
,
 KEY `auth_session_member_idx` (`member_id`),
 KEY `auth_session_expiry_idx` (`expires_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `auth_tokens` (
	`token_hash` VARCHAR(64) PRIMARY KEY NOT NULL,
	`member_id` VARCHAR(100) NOT NULL,
	`purpose` VARCHAR(255) NOT NULL,
	`credential_version` BIGINT NOT NULL,
	`expires_at` BIGINT NOT NULL,
	`created_by` VARCHAR(100) NOT NULL,
	`created_at` BIGINT NOT NULL,
	`consumed_at` BIGINT,
	`consume_nonce` VARCHAR(255),
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT `auth_token_purpose` CHECK(`purpose` in ('activate','reset'))
,
 KEY `auth_token_member_idx` (`member_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `auth_login_ids` (
	`member_id` VARCHAR(100) PRIMARY KEY NOT NULL,
	`login_id` VARCHAR(40) NOT NULL,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT `login_id_format` CHECK(CHAR_LENGTH(`login_id`) BETWEEN 3 AND 40 AND `login_id`=LOWER(`login_id`) AND REGEXP_LIKE(`login_id`,'^[a-z0-9][a-z0-9._-]*$','c'))
,
 UNIQUE KEY `auth_login_ids_login_id_unique` (`login_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `courses` (
	`id` VARCHAR(100) PRIMARY KEY NOT NULL,
	`name` VARCHAR(255) NOT NULL,
	`sub` VARCHAR(255) DEFAULT '' NOT NULL,
	`description` LONGTEXT DEFAULT ('') NOT NULL,
	`icon` VARCHAR(255) DEFAULT 'book' NOT NULL,
	`color` VARCHAR(255) DEFAULT '' NOT NULL,
	`topics` LONGTEXT DEFAULT ('[]') NOT NULL,
	`active` BIGINT DEFAULT 1 NOT NULL,
	`revision` BIGINT DEFAULT 0 NOT NULL,
	`created_at` VARCHAR(40) NOT NULL
, `package_sizes` LONGTEXT DEFAULT ('[4,8,12]') NOT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `tutoring_classes` (
	`id` VARCHAR(100) PRIMARY KEY NOT NULL,
	`course_id` VARCHAR(100) NOT NULL,
	`teacher_id` VARCHAR(100),
	`name` VARCHAR(255) NOT NULL,
	`kind` VARCHAR(255) DEFAULT 'private' NOT NULL,
	`capacity` BIGINT DEFAULT 1 NOT NULL,
	`fee_rate` BIGINT DEFAULT 0 NOT NULL,
	`status` VARCHAR(255) DEFAULT 'active' NOT NULL,
	`revision` BIGINT DEFAULT 0 NOT NULL,
	`created_at` VARCHAR(40) NOT NULL, `package_sizes` LONGTEXT,
	FOREIGN KEY (`course_id`) REFERENCES `courses`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`teacher_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT `class_kind` CHECK(`kind` in ('private','group')),
	CONSTRAINT `class_status` CHECK(`status` in ('active','paused')),
	CONSTRAINT `class_capacity` CHECK(`capacity` between 1 and 50 and (`kind`<>'private' or `capacity`=1)),
	CONSTRAINT `class_fee` CHECK(`fee_rate` between 0 and 10000000)
,
 KEY `class_teacher_idx` (`teacher_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `class_meetings` (
	`id` VARCHAR(100) PRIMARY KEY NOT NULL,
	`class_id` VARCHAR(100) NOT NULL,
	`teacher_id` VARCHAR(100),
	`date` VARCHAR(10) NOT NULL,
	`time` VARCHAR(5) NOT NULL,
	`duration` BIGINT NOT NULL,
	`mode` VARCHAR(255) NOT NULL,
	`meeting` LONGTEXT DEFAULT ('') NOT NULL,
	`location` LONGTEXT DEFAULT ('') NOT NULL,
	`note` LONGTEXT DEFAULT ('') NOT NULL,
	`status` VARCHAR(255) DEFAULT 'scheduled' NOT NULL,
	`revision` BIGINT DEFAULT 0 NOT NULL,
	`mutation_id` VARCHAR(100) DEFAULT '' NOT NULL,
	`created_by` VARCHAR(100) NOT NULL,
	`created_at` VARCHAR(40) NOT NULL,
	`closed_at` VARCHAR(40), `scheduled_teacher_id` VARCHAR(100) REFERENCES members(id), `fee_override` BIGINT, `substitution_note` VARCHAR(255) DEFAULT '' NOT NULL, `assigned_by` VARCHAR(100) REFERENCES members(id), `assigned_at` VARCHAR(40),
	FOREIGN KEY (`class_id`) REFERENCES `tutoring_classes`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`teacher_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT `meeting_status` CHECK(`status` in ('scheduled','done','cancelled')),
	CONSTRAINT `meeting_duration` CHECK(`duration` between 15 and 240),
	CONSTRAINT `meeting_mode` CHECK(`mode` in ('Daring','Tatap muka'))
,
 KEY `meeting_class_idx` (`class_id`,`date`),
 KEY `meeting_teacher_idx` (`teacher_id`,`date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `payroll_batches` (
	`id` VARCHAR(100) PRIMARY KEY NOT NULL,
	`teacher_id` VARCHAR(100) NOT NULL,
	`period_start` VARCHAR(10) NOT NULL,
	`period_end` VARCHAR(10) NOT NULL,
	`due` VARCHAR(10) NOT NULL,
	`total` BIGINT NOT NULL,
	`status` VARCHAR(255) DEFAULT 'draft' NOT NULL,
	`reference` VARCHAR(255) DEFAULT '' NOT NULL,
	`method` VARCHAR(255) DEFAULT '' NOT NULL,
	`paid_on` VARCHAR(10),
	`paid_at` VARCHAR(40),
	`note` LONGTEXT DEFAULT ('') NOT NULL,
	`revision` BIGINT DEFAULT 0 NOT NULL,
	`mutation_id` VARCHAR(100) DEFAULT '' NOT NULL,
	`created_by` VARCHAR(100) NOT NULL,
	`created_at` VARCHAR(40) NOT NULL,
	FOREIGN KEY (`teacher_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT `payroll_status` CHECK(`status` in ('draft','paid','void')),
	CONSTRAINT `payroll_total` CHECK(`total`>0),
	CONSTRAINT `payroll_period` CHECK(`period_start`<=`period_end`)
,
 KEY `payroll_teacher_idx` (`teacher_id`,`period_start`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `teaching_attendance` (
	`id` VARCHAR(100) PRIMARY KEY NOT NULL,
	`meeting_id` VARCHAR(100) NOT NULL,
	`teacher_id` VARCHAR(100) NOT NULL,
	`fee_rate` BIGINT NOT NULL,
	`note` LONGTEXT DEFAULT ('') NOT NULL,
	`status` VARCHAR(255) DEFAULT 'pending' NOT NULL,
	`review_note` LONGTEXT DEFAULT ('') NOT NULL,
	`revision` BIGINT DEFAULT 0 NOT NULL,
	`submitted_at` VARCHAR(40) NOT NULL,
	`reviewed_by` VARCHAR(100),
	`reviewed_at` VARCHAR(40),
	FOREIGN KEY (`meeting_id`) REFERENCES `class_meetings`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`teacher_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`reviewed_by`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT `teaching_attendance_status` CHECK(`status` in ('pending','approved','rejected')),
	CONSTRAINT `teaching_attendance_rate` CHECK(`fee_rate`>0 and `fee_rate`<=10000000)
,
 UNIQUE KEY `one_teaching_attendance_per_meeting` (`meeting_id`),
 KEY `teaching_attendance_teacher_idx` (`teacher_id`,`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `payroll_items` (
	`batch_id` VARCHAR(100) NOT NULL,
	`attendance_id` VARCHAR(100) NOT NULL,
	`fee_rate` BIGINT NOT NULL,
	`voided` BIGINT DEFAULT 0 NOT NULL,
	PRIMARY KEY(`batch_id`, `attendance_id`),
	FOREIGN KEY (`batch_id`) REFERENCES `payroll_batches`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`attendance_id`) REFERENCES `teaching_attendance`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT `payroll_item_rate` CHECK(`fee_rate`>0)
,
 `active_attendance_id` VARCHAR(100) GENERATED ALWAYS AS (CASE WHEN `voided`=0 THEN `attendance_id` ELSE NULL END) STORED,
 UNIQUE KEY `one_payroll_per_attendance` (`active_attendance_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE TRIGGER `members_supported_role_insert` BEFORE INSERT ON `members` FOR EACH ROW
BEGIN
 IF NEW.role NOT IN ('admin','teacher','student') THEN
 SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Unsupported account role';
 END IF;
END;
--> statement-breakpoint
CREATE TRIGGER `members_supported_role_update` BEFORE UPDATE ON `members` FOR EACH ROW
BEGIN
 IF (NEW.role NOT IN ('admin','teacher','student') AND (NEW.active<>0 OR NEW.role<>OLD.role)) AND (NOT (NEW.role <=> OLD.role) OR NOT (NEW.active <=> OLD.active)) THEN
 SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Unsupported account role';
 END IF;
END;
--> statement-breakpoint
CREATE TRIGGER `payroll_item_eligibility` BEFORE INSERT ON `payroll_items` FOR EACH ROW
BEGIN
 IF NEW.voided=0 AND NOT EXISTS(
 SELECT 1 FROM teaching_attendance a JOIN class_meetings m ON m.id=a.meeting_id JOIN payroll_batches b ON b.id=NEW.batch_id WHERE a.id=NEW.attendance_id AND a.status='approved' AND b.status='draft' AND a.teacher_id=b.teacher_id AND m.date BETWEEN b.period_start AND b.period_end AND NEW.fee_rate=a.fee_rate
) THEN
 SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Fee attendance is not eligible';
 END IF;
END;
--> statement-breakpoint
CREATE TRIGGER `paid_payroll_immutable` BEFORE UPDATE ON `payroll_batches` FOR EACH ROW
BEGIN
 IF OLD.status='paid' THEN
 SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Paid payroll is immutable';
 END IF;
END;
--> statement-breakpoint
CREATE TRIGGER `approved_fee_immutable` BEFORE UPDATE ON `teaching_attendance` FOR EACH ROW
BEGIN
 IF (OLD.status='approved' OR EXISTS(SELECT 1 FROM payroll_items i WHERE i.attendance_id=OLD.id AND i.voided=0)) AND (NOT (NEW.fee_rate <=> OLD.fee_rate) OR NOT (NEW.teacher_id <=> OLD.teacher_id) OR NOT (NEW.meeting_id <=> OLD.meeting_id)) THEN
 SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Approved fee is immutable';
 END IF;
END;
--> statement-breakpoint
CREATE TRIGGER `class_package_capacity_insert` BEFORE INSERT ON `enrollments` FOR EACH ROW
BEGIN
 IF NEW.class_id IS NOT NULL AND NEW.status='active' AND NEW.closed_at IS NULL THEN
 IF NOT EXISTS(SELECT 1 FROM tutoring_classes c WHERE c.id=NEW.class_id AND c.course_id=NEW.program_id) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Package course mismatch'; END IF;
 IF (SELECT count(*) FROM enrollments e WHERE e.class_id=NEW.class_id AND e.status='active' AND e.closed_at IS NULL AND e.id<>NEW.id)>=(SELECT capacity FROM tutoring_classes WHERE id=NEW.class_id) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Class capacity exceeded'; END IF;
 END IF;
END;
--> statement-breakpoint
CREATE TRIGGER `class_package_capacity_update` BEFORE UPDATE ON `enrollments` FOR EACH ROW
BEGIN
 IF (NEW.class_id IS NOT NULL AND NEW.status='active' AND NEW.closed_at IS NULL) AND (NOT (NEW.class_id <=> OLD.class_id) OR NOT (NEW.student_id <=> OLD.student_id) OR NOT (NEW.status <=> OLD.status) OR NOT (NEW.closed_at <=> OLD.closed_at)) THEN
 IF NOT EXISTS(SELECT 1 FROM tutoring_classes c WHERE c.id=NEW.class_id AND c.course_id=NEW.program_id) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Package course mismatch'; END IF;
 IF (SELECT count(*) FROM enrollments e WHERE e.class_id=NEW.class_id AND e.status='active' AND e.closed_at IS NULL AND e.id<>NEW.id)>=(SELECT capacity FROM tutoring_classes WHERE id=NEW.class_id) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Class capacity exceeded'; END IF;
 END IF;
END;
--> statement-breakpoint
CREATE TRIGGER `meeting_teacher_collision_insert` BEFORE INSERT ON `class_meetings` FOR EACH ROW
BEGIN
 IF NEW.status<>'cancelled' AND NEW.teacher_id IS NOT NULL THEN
 IF EXISTS(SELECT 1 FROM class_meetings m WHERE m.id<>NEW.id AND m.teacher_id=NEW.teacher_id AND m.date=NEW.date AND m.status<>'cancelled' AND (CAST(substr(m.time,1,2) AS SIGNED)*60+CAST(substr(m.time,4,2) AS SIGNED))<(CAST(substr(NEW.time,1,2) AS SIGNED)*60+CAST(substr(NEW.time,4,2) AS SIGNED)+NEW.duration) AND (CAST(substr(m.time,1,2) AS SIGNED)*60+CAST(substr(m.time,4,2) AS SIGNED)+m.duration)>(CAST(substr(NEW.time,1,2) AS SIGNED)*60+CAST(substr(NEW.time,4,2) AS SIGNED))) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Teacher schedule collision'; END IF;
 END IF;
END;
--> statement-breakpoint
CREATE TRIGGER `meeting_teacher_collision_update` BEFORE UPDATE ON `class_meetings` FOR EACH ROW
BEGIN
 IF (NEW.status<>'cancelled' AND NEW.teacher_id IS NOT NULL) AND (NOT (NEW.date <=> OLD.date) OR NOT (NEW.time <=> OLD.time) OR NOT (NEW.duration <=> OLD.duration) OR NOT (NEW.teacher_id <=> OLD.teacher_id) OR NOT (NEW.status <=> OLD.status)) THEN
 IF EXISTS(SELECT 1 FROM class_meetings m WHERE m.id<>NEW.id AND m.teacher_id=NEW.teacher_id AND m.date=NEW.date AND m.status<>'cancelled' AND (CAST(substr(m.time,1,2) AS SIGNED)*60+CAST(substr(m.time,4,2) AS SIGNED))<(CAST(substr(NEW.time,1,2) AS SIGNED)*60+CAST(substr(NEW.time,4,2) AS SIGNED)+NEW.duration) AND (CAST(substr(m.time,1,2) AS SIGNED)*60+CAST(substr(m.time,4,2) AS SIGNED)+m.duration)>(CAST(substr(NEW.time,1,2) AS SIGNED)*60+CAST(substr(NEW.time,4,2) AS SIGNED))) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Teacher schedule collision'; END IF;
 END IF;
END;
--> statement-breakpoint
CREATE TRIGGER `meeting_student_guard_insert` BEFORE INSERT ON `sessions` FOR EACH ROW
BEGIN
 IF NEW.status='scheduled' AND NEW.closed_at IS NULL THEN
 IF (SELECT count(*) FROM sessions s WHERE s.enrollment_id=NEW.enrollment_id AND s.id<>NEW.id AND (s.status='done' OR (s.status='scheduled' AND s.closed_at IS NULL)))>=(SELECT total FROM enrollments WHERE id=NEW.enrollment_id) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Package capacity exceeded'; END IF;
 IF EXISTS(SELECT 1 FROM sessions other JOIN enrollments oe ON oe.id=other.enrollment_id JOIN enrollments ne ON ne.id=NEW.enrollment_id WHERE other.id<>NEW.id AND oe.student_id=ne.student_id AND other.date=NEW.date AND other.status<>'cancelled' AND other.closed_at IS NULL AND (CAST(substr(other.time,1,2) AS SIGNED)*60+CAST(substr(other.time,4,2) AS SIGNED))<(CAST(substr(NEW.time,1,2) AS SIGNED)*60+CAST(substr(NEW.time,4,2) AS SIGNED)+NEW.duration) AND (CAST(substr(other.time,1,2) AS SIGNED)*60+CAST(substr(other.time,4,2) AS SIGNED)+other.duration)>(CAST(substr(NEW.time,1,2) AS SIGNED)*60+CAST(substr(NEW.time,4,2) AS SIGNED))) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Student schedule collision'; END IF;
 IF NEW.class_meeting_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM class_meetings m JOIN enrollments e ON e.id=NEW.enrollment_id WHERE m.id=NEW.class_meeting_id AND m.class_id=e.class_id) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Meeting package mismatch'; END IF;
 END IF;
END;
--> statement-breakpoint
CREATE TRIGGER `meeting_student_guard_update` BEFORE UPDATE ON `sessions` FOR EACH ROW
BEGIN
 IF (NEW.status='scheduled' AND NEW.closed_at IS NULL) AND (NOT (NEW.date <=> OLD.date) OR NOT (NEW.time <=> OLD.time) OR NOT (NEW.duration <=> OLD.duration) OR NOT (NEW.status <=> OLD.status) OR NOT (NEW.closed_at <=> OLD.closed_at) OR NOT (NEW.class_meeting_id <=> OLD.class_meeting_id)) THEN
 IF (SELECT count(*) FROM sessions s WHERE s.enrollment_id=NEW.enrollment_id AND s.id<>NEW.id AND (s.status='done' OR (s.status='scheduled' AND s.closed_at IS NULL)))>=(SELECT total FROM enrollments WHERE id=NEW.enrollment_id) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Package capacity exceeded'; END IF;
 IF EXISTS(SELECT 1 FROM sessions other JOIN enrollments oe ON oe.id=other.enrollment_id JOIN enrollments ne ON ne.id=NEW.enrollment_id WHERE other.id<>NEW.id AND oe.student_id=ne.student_id AND other.date=NEW.date AND other.status<>'cancelled' AND other.closed_at IS NULL AND (CAST(substr(other.time,1,2) AS SIGNED)*60+CAST(substr(other.time,4,2) AS SIGNED))<(CAST(substr(NEW.time,1,2) AS SIGNED)*60+CAST(substr(NEW.time,4,2) AS SIGNED)+NEW.duration) AND (CAST(substr(other.time,1,2) AS SIGNED)*60+CAST(substr(other.time,4,2) AS SIGNED)+other.duration)>(CAST(substr(NEW.time,1,2) AS SIGNED)*60+CAST(substr(NEW.time,4,2) AS SIGNED))) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Student schedule collision'; END IF;
 IF NEW.class_meeting_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM class_meetings m JOIN enrollments e ON e.id=NEW.enrollment_id WHERE m.id=NEW.class_meeting_id AND m.class_id=e.class_id) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Meeting package mismatch'; END IF;
 END IF;
END;
--> statement-breakpoint
CREATE TRIGGER `meeting_initial_teacher` BEFORE INSERT ON `class_meetings` FOR EACH ROW
BEGIN
 IF NEW.scheduled_teacher_id IS NULL THEN
 SET NEW.scheduled_teacher_id=NEW.teacher_id;
 END IF;
END;
--> statement-breakpoint
CREATE TRIGGER `meeting_initial_teacher_immutable` BEFORE UPDATE ON `class_meetings` FOR EACH ROW
BEGIN
 IF (OLD.scheduled_teacher_id IS NOT NULL AND NOT (NEW.scheduled_teacher_id <=> OLD.scheduled_teacher_id)) AND (NOT (NEW.scheduled_teacher_id <=> OLD.scheduled_teacher_id)) THEN
 SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Scheduled teacher is immutable';
 END IF;
END;
--> statement-breakpoint
CREATE TRIGGER `claimed_meeting_assignment_immutable` BEFORE UPDATE ON `class_meetings` FOR EACH ROW
BEGIN
 IF (EXISTS(SELECT 1 FROM teaching_attendance a WHERE a.meeting_id=OLD.id) AND (NOT (NEW.teacher_id <=> OLD.teacher_id) OR NOT (NEW.fee_override <=> OLD.fee_override) OR NEW.date<>OLD.date OR NEW.time<>OLD.time OR NEW.duration<>OLD.duration OR NEW.class_id<>OLD.class_id)) AND (NOT (NEW.teacher_id <=> OLD.teacher_id) OR NOT (NEW.fee_override <=> OLD.fee_override) OR NOT (NEW.date <=> OLD.date) OR NOT (NEW.time <=> OLD.time) OR NOT (NEW.duration <=> OLD.duration) OR NOT (NEW.class_id <=> OLD.class_id)) THEN
 SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Claimed meeting assignment is immutable';
 END IF;
END;
--> statement-breakpoint
CREATE TRIGGER `teaching_actual_teacher_insert` BEFORE INSERT ON `teaching_attendance` FOR EACH ROW
BEGIN
 IF NOT EXISTS(SELECT 1 FROM class_meetings m WHERE m.id=NEW.meeting_id AND m.teacher_id=NEW.teacher_id) THEN
 SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Fee attendance is not eligible';
 END IF;
END;
--> statement-breakpoint
CREATE TRIGGER `teaching_actual_teacher_update` BEFORE UPDATE ON `teaching_attendance` FOR EACH ROW
BEGIN
 IF (NOT EXISTS(SELECT 1 FROM class_meetings m WHERE m.id=NEW.meeting_id AND m.teacher_id=NEW.teacher_id)) AND (NOT (NEW.teacher_id <=> OLD.teacher_id) OR NOT (NEW.meeting_id <=> OLD.meeting_id)) THEN
 SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Fee attendance is not eligible';
 END IF;
END;
--> statement-breakpoint
INSERT INTO courses(id,name,sub,description,icon,color,topics,created_at) VALUES('math','Matematika','Kelas 6 SD · Privat','Pahami konsep, taklukkan soal. Belajar matematika dengan cara yang dekat dan menyenangkan.','math','','["Bilangan & operasi hitung","Pecahan dan persentase","Geometri dan pengukuran","Statistika dan peluang"]','2026-12-03T00:00:00.000Z') ON DUPLICATE KEY UPDATE id=VALUES(id);
--> statement-breakpoint
INSERT INTO courses(id,name,sub,description,icon,color,topics,created_at) VALUES('tahsin','Tahsin Al-Qur’an','Level dasar · Privat','Perbaiki bacaan Al-Qur’an secara bertahap melalui bimbingan makhraj dan tajwid.','quran','mint','["Adab membaca Al-Qur’an","Makharijul huruf","Nun sukun dan tanwin","Latihan bacaan terpandu"]','2026-12-03T00:00:00.000Z') ON DUPLICATE KEY UPDATE id=VALUES(id);
--> statement-breakpoint
INSERT INTO courses(id,name,sub,description,icon,color,topics,created_at) VALUES('arab','Bahasa Arab','Percakapan · Kelompok','Mulai percakapan sehari-hari dan kenali kosakata Bahasa Arab dengan lebih percaya diri.','language','peach','["Salam dan perkenalan","Keluarga dan rumah","Bilangan dan waktu","Percakapan sehari-hari"]','2026-12-03T00:00:00.000Z') ON DUPLICATE KEY UPDATE id=VALUES(id);
--> statement-breakpoint
INSERT INTO courses(id,name,sub,description,icon,color,topics,created_at) VALUES('tahfidz','Tahfidz Al-Qur’an','Juz 30 · Privat','Bangun kebiasaan menghafal dan murajaah dengan target yang sesuai kemampuan.','quran','mint','["Rencana hafalan personal","Setoran hafalan","Murajaah terarah","Evaluasi pekanan"]','2026-12-03T00:00:00.000Z') ON DUPLICATE KEY UPDATE id=VALUES(id);
--> statement-breakpoint
INSERT INTO courses(id,name,sub,description,icon,color,topics,created_at) VALUES('sains','IPA','Kelas 6 SD · Kelompok','Jelajahi sains di sekitar kita melalui konsep sederhana dan latihan yang kontekstual.','spark','purple','["Makhluk hidup","Energi dan perubahannya","Bumi dan tata surya","Latihan penalaran sains"]','2026-12-03T00:00:00.000Z') ON DUPLICATE KEY UPDATE id=VALUES(id);
--> statement-breakpoint
INSERT INTO courses(id,name,sub,description,icon,color,topics,created_at) VALUES('art','Digital Art','Pemula · Kelompok','Tuangkan ide menjadi karya. Pelajari dasar menggambar digital dari langkah pertama.','art','peach','["Bentuk dan komposisi","Warna dan pencahayaan","Sketsa digital","Proyek ilustrasi"]','2026-12-03T00:00:00.000Z') ON DUPLICATE KEY UPDATE id=VALUES(id);
