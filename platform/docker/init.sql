-- A normal role, as on Render. The image's own postgres role is a superuser and bypasses row-level security.
CREATE ROLE tablebloom LOGIN PASSWORD 'tablebloom';
CREATE DATABASE tablebloom OWNER tablebloom;
