import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import type { ToolContext } from "@lovable.dev/mcp-js";
import adminListTablesTool from "@/lib/mcp/tools/admin-list-tables";

const rpcMock = vi.hoisted(() => vi.fn());

vi.mock("@supabase/supabase-js", () => ({
  createClient: vi.fn(() => ({ rpc: rpcMock })),
}));

const migration = readFileSync(
  "supabase/migrations/20260912090000_admin_public_schema_metadata.sql",
  "utf8",
);

const authenticatedContext = {
  isAuthenticated: () => true,
  getToken: () => "user-token",
  getUserId: () => "admin-user",
} as unknown as ToolContext;

const unauthenticatedContext = {
  isAuthenticated: () => false,
  getToken: () => "",
  getUserId: () => null,
} as unknown as ToolContext;

type ToolResult = {
  isError?: boolean;
  structuredContent?: {
    result?: { tables?: unknown };
    error?: { code?: unknown; message?: unknown };
  };
};

function asToolResult(value: unknown): ToolResult {
  return value as ToolResult;
}

function configureRpc(metadataResponse: { data: unknown; error: unknown }) {
  rpcMock.mockImplementation(async (name: string) => {
    if (name === "has_role") return { data: true, error: null };
    return metadataResponse;
  });
  return rpcMock;
}

describe("admin_list_tables RPC contract", () => {
  it("defines the fixed, admin-only stable security-definer RPC and exact ACL", () => {
    expect(migration).toContain(
      "CREATE OR REPLACE FUNCTION public.admin_list_public_schema_metadata(",
    );
    expect(migration).toContain("_table_names text[]");
    expect(migration).toContain("_include_columns boolean");
    expect(migration).toContain("table_name text,");
    expect(migration).toContain("column_name text,");
    expect(migration).toContain("data_type text,");
    expect(migration).toContain("is_nullable boolean,");
    expect(migration).toContain("ordinal_position integer");
    expect(migration).toContain(
      "LANGUAGE plpgsql\nSTABLE\nSECURITY DEFINER\nSET search_path = pg_catalog, public",
    );
    expect(migration).toContain("auth.uid() IS NULL");
    expect(migration).toContain(
      "public.has_role(auth.uid(), 'admin'::public.app_role) IS NOT TRUE",
    );
    expect(migration).toContain("information_schema.tables");
    expect(migration).toContain("information_schema.columns");
    expect(migration).toContain("tables.table_schema = 'public'");
    expect(migration).toContain("tables.table_name::text = ANY (_table_names)");
    expect(migration).toContain("cardinality(_table_names), 0) > 50");
    expect(migration).not.toMatch(/EXECUTE\s+format/i);
    expect(migration).toContain(
      "REVOKE ALL ON FUNCTION public.admin_list_public_schema_metadata(text[], boolean)\n  FROM PUBLIC, anon, authenticated, service_role;",
    );
    expect(migration).toContain(
      "GRANT EXECUTE ON FUNCTION public.admin_list_public_schema_metadata(text[], boolean)\n  TO authenticated;",
    );
    expect(migration).not.toContain("TO service_role");
  });
});

describe("admin_list_tables adapter contract", () => {
  afterEach(() => rpcMock.mockReset());

  it("keeps the admin guard before any user-scoped RPC call", async () => {
    const result = asToolResult(
      await adminListTablesTool.handler(
        { include_columns: true, table: undefined },
        unauthenticatedContext,
      ),
    );

    expect(result.isError).toBe(true);
    expect(result.structuredContent?.error?.code).toBe("unauthenticated");
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it("grants access to super_admin when the admin role check is false", async () => {
    rpcMock.mockImplementation(async (name: string, args?: { _role?: string }) => {
      if (name === "has_role") {
        if (args?._role === "admin") return { data: false, error: null };
        if (args?._role === "super_admin") return { data: true, error: null };
      }
      return {
        data: [
          {
            table_name: "alpha",
            column_name: null,
            data_type: null,
            is_nullable: null,
            ordinal_position: null,
          },
        ],
        error: null,
      };
    });

    const result = asToolResult(
      await adminListTablesTool.handler(
        { include_columns: false, table: undefined },
        authenticatedContext,
      ),
    );

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toEqual({ result: { tables: ["alpha"] } });
    expect(rpcMock).toHaveBeenNthCalledWith(1, "has_role", {
      _user_id: "admin-user",
      _role: "admin",
    });
    expect(rpcMock).toHaveBeenNthCalledWith(2, "has_role", {
      _user_id: "admin-user",
      _role: "super_admin",
    });
    expect(rpcMock).toHaveBeenLastCalledWith("admin_list_public_schema_metadata", {
      _table_names: [],
      _include_columns: false,
    });
  });

  it("returns forbidden for an authenticated caller with neither admin role", async () => {
    rpcMock.mockImplementation(async (name: string) => {
      if (name === "has_role") return { data: false, error: null };
      return { data: [], error: null };
    });

    const result = asToolResult(
      await adminListTablesTool.handler(
        { include_columns: false, table: undefined },
        authenticatedContext,
      ),
    );

    expect(result.isError).toBe(true);
    expect(result.structuredContent?.error?.code).toBe("forbidden");
    expect(rpcMock).toHaveBeenCalledWith("has_role", {
      _user_id: "admin-user",
      _role: "super_admin",
    });
    expect(rpcMock).not.toHaveBeenCalledWith(
      "admin_list_public_schema_metadata",
      expect.anything(),
    );
  });

  it("uses the user-scoped reviewed RPC and preserves the table-list shape", async () => {
    const rpc = configureRpc({
      data: [
        {
          table_name: "zeta",
          column_name: null,
          data_type: null,
          is_nullable: null,
          ordinal_position: null,
        },
        {
          table_name: "alpha",
          column_name: null,
          data_type: null,
          is_nullable: null,
          ordinal_position: null,
        },
      ],
      error: null,
    });

    const result = asToolResult(
      await adminListTablesTool.handler(
        { include_columns: false, table: undefined },
        authenticatedContext,
      ),
    );

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toEqual({ result: { tables: ["alpha", "zeta"] } });
    expect(rpc).toHaveBeenNthCalledWith(1, "has_role", { _user_id: "admin-user", _role: "admin" });
    expect(rpc).toHaveBeenNthCalledWith(2, "admin_list_public_schema_metadata", {
      _table_names: [],
      _include_columns: false,
    });
  });

  it("takes the column path for a table filter even when include_columns is false", async () => {
    const rpc = configureRpc({
      data: [
        {
          table_name: "profiles",
          column_name: "id",
          data_type: "uuid",
          is_nullable: false,
          ordinal_position: 1,
        },
      ],
      error: null,
    });

    const result = asToolResult(
      await adminListTablesTool.handler(
        { include_columns: false, table: "profiles" },
        authenticatedContext,
      ),
    );

    expect(result.structuredContent).toEqual({
      result: { tables: { profiles: [{ name: "id", type: "uuid", nullable: false }] } },
    });
    expect(rpc).toHaveBeenLastCalledWith("admin_list_public_schema_metadata", {
      _table_names: ["profiles"],
      _include_columns: true,
    });
  });

  it.each(["public.profiles", "profiles*", "profiles;drop", "a".repeat(64)])(
    "rejects unsafe table input %s before metadata RPC",
    async (table) => {
      const rpc = configureRpc({ data: [], error: null });

      const result = asToolResult(
        await adminListTablesTool.handler({ include_columns: true, table }, authenticatedContext),
      );

      expect(result.isError).toBe(true);
      expect(result.structuredContent?.error?.code).toBe("invalid_input");
      expect(rpc).toHaveBeenCalledTimes(1);
      expect(rpc).not.toHaveBeenCalledWith("admin_list_public_schema_metadata", expect.anything());
    },
  );

  it("fails closed on an RPC error or a non-array/malformed response", async () => {
    const rpcError = configureRpc({ data: null, error: { message: "permission denied" } });
    const rpcFailure = asToolResult(
      await adminListTablesTool.handler(
        { include_columns: true, table: undefined },
        authenticatedContext,
      ),
    );
    expect(rpcFailure.isError).toBe(true);
    expect(rpcFailure.structuredContent?.error?.code).toBe("schema_read_failed");
    expect(rpcFailure.structuredContent?.error?.message).not.toContain("permission denied");
    expect(rpcError).toHaveBeenCalledWith("admin_list_public_schema_metadata", {
      _table_names: [],
      _include_columns: true,
    });

    rpcMock.mockReset();
    const malformedRpc = configureRpc({ data: null, error: null });
    const malformed = asToolResult(
      await adminListTablesTool.handler(
        { include_columns: true, table: undefined },
        authenticatedContext,
      ),
    );
    expect(malformed.isError).toBe(true);
    expect(malformed.structuredContent?.error?.code).toBe("schema_read_invalid");
    expect(malformedRpc).toHaveBeenCalledWith("admin_list_public_schema_metadata", {
      _table_names: [],
      _include_columns: true,
    });

    rpcMock.mockReset();
    const malformedRowRpc = configureRpc({
      data: [
        {
          table_name: "profiles",
          column_name: null,
          data_type: null,
          is_nullable: null,
          ordinal_position: null,
        },
      ],
      error: null,
    });
    const malformedRow = asToolResult(
      await adminListTablesTool.handler(
        { include_columns: true, table: undefined },
        authenticatedContext,
      ),
    );
    expect(malformedRow.isError).toBe(true);
    expect(malformedRow.structuredContent?.error?.code).toBe("schema_read_invalid");
    expect(malformedRowRpc).toHaveBeenCalledWith("admin_list_public_schema_metadata", {
      _table_names: [],
      _include_columns: true,
    });
  });

  it("uses a null-prototype grouping object for identifier-shaped table names", async () => {
    configureRpc({
      data: [
        {
          table_name: "__proto__",
          column_name: "id",
          data_type: "integer",
          is_nullable: true,
          ordinal_position: 1,
        },
      ],
      error: null,
    });

    const result = asToolResult(
      await adminListTablesTool.handler(
        { include_columns: true, table: undefined },
        authenticatedContext,
      ),
    );
    const tables = result.structuredContent?.result?.tables as Record<string, unknown>;
    expect(Object.prototype.hasOwnProperty.call(tables, "__proto__")).toBe(true);
    expect(({} as { polluted?: boolean }).polluted).toBeUndefined();
  });

  it("rejects duplicate RPC rows instead of returning ambiguous schema", async () => {
    configureRpc({
      data: [
        {
          table_name: "profiles",
          column_name: "id",
          data_type: "uuid",
          is_nullable: false,
          ordinal_position: 1,
        },
        {
          table_name: "profiles",
          column_name: "id",
          data_type: "uuid",
          is_nullable: false,
          ordinal_position: 1,
        },
      ],
      error: null,
    });

    const result = asToolResult(
      await adminListTablesTool.handler(
        { include_columns: true, table: undefined },
        authenticatedContext,
      ),
    );
    expect(result.isError).toBe(true);
    expect(result.structuredContent?.error?.code).toBe("schema_read_invalid");
  });
});
