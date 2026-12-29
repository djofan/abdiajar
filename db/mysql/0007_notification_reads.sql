CREATE TABLE notification_reads (
  member_id VARCHAR(100) NOT NULL,
  audit_id VARCHAR(100) NOT NULL,
  read_at VARCHAR(40) NOT NULL,
  PRIMARY KEY (member_id,audit_id),
  FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE,
  FOREIGN KEY (audit_id) REFERENCES audit_log(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
