-- Back to a year at twelve times the monthly price. Payments already made keep their amount.
UPDATE plans SET annual_paise=monthly_paise*12;
ALTER TABLE plans DROP CONSTRAINT plans_annual_paise_check;
ALTER TABLE plans ADD CONSTRAINT plans_annual_paise_check CHECK (annual_paise >= 99900 * 12);
DELETE FROM schema_migrations WHERE name='0006_yearly_prices.sql';
