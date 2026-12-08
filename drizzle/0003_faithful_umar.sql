CREATE TABLE `auth_login_ids` (
	`member_id` text PRIMARY KEY NOT NULL,
	`login_id` text NOT NULL,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "login_id_format" CHECK(length("auth_login_ids"."login_id") between 3 and 40 and "auth_login_ids"."login_id"=lower("auth_login_ids"."login_id") and "auth_login_ids"."login_id" glob '[a-z0-9]*' and "auth_login_ids"."login_id" not glob '*[^a-z0-9._-]*')
);
--> statement-breakpoint
CREATE UNIQUE INDEX `auth_login_ids_login_id_unique` ON `auth_login_ids` (`login_id`);
--> statement-breakpoint
-- Preserve account IDs, passwords, sessions, and family links. Ambiguous or
-- unsuitable email prefixes receive a unique ID in the reserved akun- namespace.
WITH candidates AS (
 SELECT id,rowid AS account_number,lower(substr(email,1,instr(email,'@')-1)) AS base
 FROM members
)
INSERT INTO auth_login_ids(member_id,login_id)
SELECT c.id,CASE
 WHEN length(c.base) BETWEEN 3 AND 40
  AND c.base GLOB '[a-z0-9]*' AND c.base NOT GLOB '*[^a-z0-9._-]*'
  AND c.base NOT LIKE 'akun-%'
  AND (SELECT count(*) FROM candidates other WHERE other.base=c.base)=1
 THEN c.base ELSE 'akun-'||c.account_number END
FROM candidates c;
