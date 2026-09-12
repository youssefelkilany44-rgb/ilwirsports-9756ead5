-- Append-only migration for the admin_list_tables MCP tool.
-- This migration is intentionally not executed by the implementation worker.

CREATE OR REPLACE FUNCTION public.admin_list_public_schema_metadata(
  _table_names text[],
  _include_columns boolean
)
RETURNS TABLE(
  table_name text,
  column_name text,
  data_type text,
  is_nullable boolean,
  ordinal_position integer
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF auth.uid() IS NULL
     OR (public.has_role(auth.uid(), 'admin'::public.app_role) IS NOT TRUE
         AND public.has_role(auth.uid(), 'super_admin'::public.app_role) IS NOT TRUE) THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501';
  END IF;

  IF COALESCE(cardinality(_table_names), 0) > 50 THEN
    RAISE EXCEPTION 'Too many table names requested' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM unnest(COALESCE(_table_names, ARRAY[]::text[])) AS requested(name)
    WHERE requested.name IS NULL
       OR char_length(requested.name) > 63
       OR requested.name !~ '^[a-zA-Z_][a-zA-Z0-9_]*$'
  ) THEN
    RAISE EXCEPTION 'Invalid table name requested' USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  SELECT
    tables.table_name::text,
    CASE WHEN _include_columns THEN columns.column_name::text ELSE NULL::text END,
    CASE WHEN _include_columns THEN columns.data_type::text ELSE NULL::text END,
    CASE WHEN _include_columns THEN columns.is_nullable = 'YES' ELSE NULL::boolean END,
    CASE WHEN _include_columns THEN columns.ordinal_position ELSE NULL::integer END
  FROM information_schema.tables AS tables
  LEFT JOIN information_schema.columns AS columns
    ON columns.table_schema = tables.table_schema
   AND columns.table_name = tables.table_name
   AND _include_columns
  WHERE tables.table_schema = 'public'
    AND (
      COALESCE(cardinality(_table_names), 0) = 0
      OR tables.table_name::text = ANY (_table_names)
    )
  ORDER BY tables.table_name, columns.ordinal_position;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_public_schema_metadata(text[], boolean)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_list_public_schema_metadata(text[], boolean)
  TO authenticated;
