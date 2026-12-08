-- Older invoices stored a UTC verification timestamp. Display its Indonesian calendar date.
-- Explicit dates entered through the new manual-payment flow remain unchanged.
UPDATE invoices SET paid_on=date(paid_at,'+7 hours')
WHERE status='paid' AND paid_at IS NOT NULL
AND (paid_on IS NULL OR paid_on=substr(paid_at,1,10))
AND NOT EXISTS(SELECT 1 FROM audit_log a WHERE a.entity_id=invoices.id AND a.action='invoice.manual-payment');
