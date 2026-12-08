-- Keep member IDs used by historical payments, reports and audit entries.
-- Retire all parent access without deleting those records.
DELETE FROM auth_sessions WHERE member_id IN (SELECT id FROM members WHERE role='parent');
--> statement-breakpoint
DELETE FROM auth_tokens WHERE member_id IN (SELECT id FROM members WHERE role='parent');
--> statement-breakpoint
DELETE FROM auth_credentials WHERE member_id IN (SELECT id FROM members WHERE role='parent');
--> statement-breakpoint
DELETE FROM auth_login_ids WHERE member_id IN (SELECT id FROM members WHERE role='parent');
--> statement-breakpoint
UPDATE members SET active=0 WHERE role='parent';
--> statement-breakpoint
CREATE TRIGGER members_supported_role_insert
BEFORE INSERT ON members
WHEN NEW.role NOT IN ('admin','teacher','student')
BEGIN
  SELECT RAISE(ABORT, 'Unsupported account role');
END;
--> statement-breakpoint
CREATE TRIGGER members_supported_role_update
BEFORE UPDATE OF role,active ON members
WHEN NEW.role NOT IN ('admin','teacher','student') AND (NEW.active<>0 OR NEW.role<>OLD.role)
BEGIN
  SELECT RAISE(ABORT, 'Unsupported account role');
END;
