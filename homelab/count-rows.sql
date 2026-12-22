-- One line per table: name|rows. Read-only.
SELECT format('SELECT %L || ''|'' || count(*) FROM %I', tablename, tablename)
FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename
\gexec
