SET lock_timeout = '8s';

ALTER TABLE public.mcp_tool_calls
  ADD COLUMN IF NOT EXISTS reason text,
  ADD COLUMN IF NOT EXISTS args_hash text;
