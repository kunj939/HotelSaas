-- Turns off every online order link. Orders already placed stay.
DROP TABLE order_links;
DELETE FROM schema_migrations WHERE name='0005_online_orders.sql';
