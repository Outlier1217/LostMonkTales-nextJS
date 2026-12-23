-- Apply as the schema owner to a fresh isolated copy only.
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO lm_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO lm_app;
REVOKE ALL ON TABLE public._prisma_migrations FROM lm_app;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.store_finance FROM lm_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO lm_app;
