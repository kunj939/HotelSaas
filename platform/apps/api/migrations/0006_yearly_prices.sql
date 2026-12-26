-- A year now costs less than twelve months. Only the lowest allowed yearly price changes. Rollback: migrations/rollback/0006_yearly_prices.sql
ALTER TABLE plans DROP CONSTRAINT plans_annual_paise_check;
ALTER TABLE plans ADD CONSTRAINT plans_annual_paise_check CHECK (annual_paise >= 999900);
