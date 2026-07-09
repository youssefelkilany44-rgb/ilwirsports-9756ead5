
CREATE TABLE public.mcp_tool_calls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  user_id uuid,
  tool text NOT NULL,
  duration_ms integer,
  ok boolean NOT NULL DEFAULT true,
  error_code text,
  error_message text,
  rate_limited boolean NOT NULL DEFAULT false
);
CREATE INDEX mcp_tool_calls_created_at_idx ON public.mcp_tool_calls (created_at DESC);
CREATE INDEX mcp_tool_calls_tool_idx ON public.mcp_tool_calls (tool);
CREATE INDEX mcp_tool_calls_user_idx ON public.mcp_tool_calls (user_id);

GRANT SELECT ON public.mcp_tool_calls TO authenticated;
GRANT ALL ON public.mcp_tool_calls TO service_role;

ALTER TABLE public.mcp_tool_calls ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can read mcp_tool_calls"
  ON public.mcp_tool_calls
  FOR SELECT
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));
