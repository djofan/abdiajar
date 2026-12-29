ALTER TABLE invoices ADD COLUMN billing_kind text NOT NULL DEFAULT 'session';
CREATE TABLE invoice_payments (id text PRIMARY KEY NOT NULL,invoice_id text NOT NULL REFERENCES invoices(id),amount integer NOT NULL CHECK(amount>0),paid_on text NOT NULL,method text NOT NULL,reference text NOT NULL DEFAULT '',created_by text NOT NULL REFERENCES members(id),created_at text NOT NULL);
CREATE INDEX invoice_payments_invoice_idx ON invoice_payments(invoice_id,created_at);
