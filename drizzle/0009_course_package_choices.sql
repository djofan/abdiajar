ALTER TABLE `courses` ADD `package_sizes` text DEFAULT '[4,8,12]' NOT NULL;--> statement-breakpoint
ALTER TABLE `tutoring_classes` ADD `package_sizes` text;