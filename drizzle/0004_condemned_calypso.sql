ALTER TABLE `sessions` ADD `attendance` text DEFAULT 'unrecorded' NOT NULL;--> statement-breakpoint
ALTER TABLE `sessions` ADD `attendance_note` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `sessions` ADD `attendance_at` text;--> statement-breakpoint
ALTER TABLE `sessions` ADD `attendance_by` text REFERENCES members(id);--> statement-breakpoint
ALTER TABLE `sessions` ADD `report_topic` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `sessions` ADD `report_progress` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `sessions` ADD `report_homework` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `sessions` ADD `report_next` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `sessions` ADD `report_at` text;--> statement-breakpoint
ALTER TABLE `sessions` ADD `report_by` text REFERENCES members(id);
--> statement-breakpoint
-- Existing completed sessions retain their journals. Their attendance is
-- identified as migrated history rather than a newly submitted check-in.
UPDATE sessions SET attendance='present',attendance_note='Riwayat dari sesi yang telah selesai sebelum fitur absensi.',attendance_at=coalesce(completed_at,created_at),attendance_by=created_by,report_progress=journal,report_at=CASE WHEN journal<>'' THEN coalesce(completed_at,created_at) END,report_by=CASE WHEN journal<>'' THEN created_by END WHERE status='done';
