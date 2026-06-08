-- enqueue_email is SECURITY DEFINER owned by sandbox_exec. That role lacked
-- USAGE on the pgmq schema, so pgmq.send() failed inside the definer and every
-- auth email enqueue returned "Failed to enqueue email".
GRANT USAGE ON SCHEMA pgmq TO sandbox_exec;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA pgmq TO sandbox_exec;
GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA pgmq TO sandbox_exec;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA pgmq TO sandbox_exec;
ALTER DEFAULT PRIVILEGES IN SCHEMA pgmq GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO sandbox_exec;
ALTER DEFAULT PRIVILEGES IN SCHEMA pgmq GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO sandbox_exec;
ALTER DEFAULT PRIVILEGES IN SCHEMA pgmq GRANT EXECUTE ON FUNCTIONS TO sandbox_exec;