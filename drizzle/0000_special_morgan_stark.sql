CREATE TABLE `attempts` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`student_id` text NOT NULL,
	`type` text NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`started` integer NOT NULL,
	`deadline` integer NOT NULL,
	`answers` text DEFAULT '{}' NOT NULL,
	`flags` text DEFAULT '[]' NOT NULL,
	`current` integer DEFAULT 0 NOT NULL,
	`correct` integer,
	`score` integer,
	`submitted` integer,
	`revision` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`student_id`) REFERENCES `students`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "attempt_status" CHECK("attempts"."status" in ('active','submitted'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `one_active_attempt` ON `attempts` (`user_id`) WHERE "attempts"."status"='active';--> statement-breakpoint
CREATE INDEX `attempt_student_idx` ON `attempts` (`student_id`,`status`);--> statement-breakpoint
CREATE TABLE `audit_log` (
	`id` text PRIMARY KEY NOT NULL,
	`member_id` text NOT NULL,
	`action` text NOT NULL,
	`entity_id` text NOT NULL,
	`description` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `enrollments` (
	`id` text PRIMARY KEY NOT NULL,
	`student_id` text NOT NULL,
	`program_id` text NOT NULL,
	`teacher_id` text,
	`total` integer DEFAULT 8 NOT NULL,
	`rate` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'requested' NOT NULL,
	`revision` integer DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`student_id`) REFERENCES `students`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`teacher_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "enrollment_status" CHECK("enrollments"."status" in ('requested','active','paused')),
	CONSTRAINT "enrollment_amounts" CHECK("enrollments"."total" between 1 and 200 and "enrollments"."rate" between 0 and 10000000)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `student_program_unique` ON `enrollments` (`student_id`,`program_id`);--> statement-breakpoint
CREATE INDEX `teacher_enrollment_idx` ON `enrollments` (`teacher_id`);--> statement-breakpoint
CREATE TABLE `invoices` (
	`id` text PRIMARY KEY NOT NULL,
	`number` text NOT NULL,
	`enrollment_id` text NOT NULL,
	`title` text NOT NULL,
	`quantity` integer NOT NULL,
	`rate` integer NOT NULL,
	`amount` integer NOT NULL,
	`due` text NOT NULL,
	`period` text NOT NULL,
	`status` text DEFAULT 'unpaid' NOT NULL,
	`reference` text DEFAULT '' NOT NULL,
	`method` text DEFAULT '' NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`revision` integer DEFAULT 0 NOT NULL,
	`created_by` text NOT NULL,
	`created_at` text NOT NULL,
	`paid_at` text,
	FOREIGN KEY (`enrollment_id`) REFERENCES `enrollments`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "invoice_status" CHECK("invoices"."status" in ('unpaid','pending','paid','void')),
	CONSTRAINT "invoice_total" CHECK("invoices"."quantity" between 1 and 200 and "invoices"."rate">0 and "invoices"."amount"="invoices"."quantity"*"invoices"."rate")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `invoices_number_unique` ON `invoices` (`number`);--> statement-breakpoint
CREATE INDEX `invoice_enrollment_idx` ON `invoices` (`enrollment_id`);--> statement-breakpoint
CREATE TABLE `material_reads` (
	`user_id` text NOT NULL,
	`material_id` text NOT NULL,
	`created_at` text NOT NULL,
	PRIMARY KEY(`user_id`, `material_id`)
);
--> statement-breakpoint
CREATE TABLE `members` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text,
	`email` text NOT NULL,
	`name` text NOT NULL,
	`role` text NOT NULL,
	`active` integer DEFAULT 1 NOT NULL,
	`created_at` text NOT NULL,
	CONSTRAINT "member_role" CHECK("members"."role" in ('admin','teacher','student','parent'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `members_user_id_unique` ON `members` (`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `members_email_unique` ON `members` (`email`);--> statement-breakpoint
CREATE TABLE `payment_orders` (
	`id` text PRIMARY KEY NOT NULL,
	`invoice_id` text NOT NULL,
	`order_id` text NOT NULL,
	`amount` integer NOT NULL,
	`url` text DEFAULT '' NOT NULL,
	`status` text NOT NULL,
	`production` integer DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`invoice_id`) REFERENCES `invoices`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `payment_orders_order_id_unique` ON `payment_orders` (`order_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `one_open_order` ON `payment_orders` (`invoice_id`) WHERE "payment_orders"."status" in ('creating','pending');--> statement-breakpoint
CREATE TABLE `schedule_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`enrollment_id` text NOT NULL,
	`session_id` text,
	`session_revision` integer,
	`date` text NOT NULL,
	`time` text NOT NULL,
	`duration` integer NOT NULL,
	`mode` text NOT NULL,
	`reason` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`created_by` text NOT NULL,
	`resolved_by` text,
	`created_at` text NOT NULL,
	`resolved_at` text,
	FOREIGN KEY (`enrollment_id`) REFERENCES `enrollments`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`session_id`) REFERENCES `sessions`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`resolved_by`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "request_status" CHECK("schedule_requests"."status" in ('pending','approved','rejected','withdrawn'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `one_pending_reschedule` ON `schedule_requests` (`session_id`) WHERE "schedule_requests"."status"='pending' and "schedule_requests"."session_id" is not null;--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`enrollment_id` text NOT NULL,
	`date` text NOT NULL,
	`time` text NOT NULL,
	`duration` integer NOT NULL,
	`mode` text NOT NULL,
	`meeting` text DEFAULT '' NOT NULL,
	`location` text DEFAULT '' NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`journal` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'scheduled' NOT NULL,
	`revision` integer DEFAULT 0 NOT NULL,
	`created_by` text NOT NULL,
	`created_at` text NOT NULL,
	`completed_at` text,
	FOREIGN KEY (`enrollment_id`) REFERENCES `enrollments`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "session_status" CHECK("sessions"."status" in ('scheduled','done','cancelled')),
	CONSTRAINT "session_duration" CHECK("sessions"."duration" between 15 and 240),
	CONSTRAINT "session_mode" CHECK("sessions"."mode" in ('Daring','Tatap muka'))
);
--> statement-breakpoint
CREATE INDEX `session_schedule_idx` ON `sessions` (`date`,`time`);--> statement-breakpoint
CREATE INDEX `session_enrollment_idx` ON `sessions` (`enrollment_id`);--> statement-breakpoint
CREATE TABLE `settings` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text DEFAULT 'Abdiajar' NOT NULL,
	`payment_instructions` text DEFAULT '' NOT NULL,
	`support_url` text DEFAULT 'https://abdiajar.framer.ai/' NOT NULL,
	`revision` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `students` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`grade` text NOT NULL,
	`school` text DEFAULT '' NOT NULL,
	`student_email` text,
	`parent_email` text,
	`active` integer DEFAULT 1 NOT NULL,
	`goal` integer DEFAULT 4 NOT NULL,
	`revision` integer DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL,
	CONSTRAINT "student_goal" CHECK("students"."goal" between 1 and 14)
);
--> statement-breakpoint
CREATE INDEX `student_email_idx` ON `students` (`student_email`);--> statement-breakpoint
CREATE INDEX `parent_email_idx` ON `students` (`parent_email`);