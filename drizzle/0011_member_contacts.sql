-- Preserve the legacy account key used by existing pupil links.
-- Contact fields can be edited without changing that key or the login ID.
ALTER TABLE members ADD COLUMN contact_email text;
--> statement-breakpoint
ALTER TABLE members ADD COLUMN phone text NOT NULL DEFAULT '';
--> statement-breakpoint
UPDATE members SET contact_email=email;
