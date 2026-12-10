-- Preserve legacy account/pupil links and existing login credentials.
ALTER TABLE members ADD COLUMN contact_email VARCHAR(254) NULL;
--> statement-breakpoint
ALTER TABLE members ADD COLUMN phone VARCHAR(20) NOT NULL DEFAULT '';
--> statement-breakpoint
UPDATE members SET contact_email=email;
