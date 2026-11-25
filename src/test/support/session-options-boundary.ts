import type { SessionOptionsReadClient } from "@/lib/mcp/session-options-read.server";

export const OPTIONS_PRIVATE = "PRIVATE_SESSION_OPTIONS_BACKEND_SENTINEL";
export const FOOTBALL_ID = "11111111-1111-4111-8111-111111111111";
export const FUTSAL_ID = "22222222-2222-4222-8222-222222222222";
export const BADMINTON_ID = "33333333-3333-4333-8333-333333333333";
export type OptionRow = Record<string, unknown>;
export interface OptionsRead {
  columns: string[];
  exact: boolean;
  limit: number;
  order: Array<{ column: string; ascending: boolean }>;
}
export interface OptionsControl {
  cap?: number;
  throws?: boolean;
  response?: unknown;
  respond?: (read: OptionsRead, rows: OptionRow[], count: number) => unknown;
}
interface Query extends PromiseLike<unknown> {
  select(columns: string, options: { count: "exact" }): Query;
  order(column: string, options: { ascending: boolean }): Query;
  limit(value: number): Query;
  insert(value: unknown): never;
  update(value: unknown): never;
  delete(): never;
}
export function optionSport(index: number, name: string, overrides: OptionRow = {}): OptionRow {
  return {
    id: "aaaaaaaa-aaaa-4aaa-8aaa-" + String(index).padStart(12, "0"),
    name,
    slug: "sport-" + index,
    internal_note: OPTIONS_PRIVATE,
    ...overrides,
  };
}

/** External database boundary only. Exact pre-limit count, selected columns,
 * both ordering keys and provider truncation are executed here; the real
 * reader, handler, canonical choices and serializer are never replaced. */
export function createOptionsBoundary() {
  const state: { rows: OptionRow[]; control: OptionsControl } = {
    rows: [
      optionSport(1, "Football", { id: FOOTBALL_ID, slug: "football" }),
      optionSport(2, "Futsal", { id: FUTSAL_ID, slug: "futsal" }),
      optionSport(3, "Badminton", { id: BADMINTON_ID, slug: "badminton" }),
    ],
    control: {},
  };
  const reads: OptionsRead[] = [];
  const writes: Array<{ operation: string; value?: unknown }> = [];
  function query(): Query {
    let columns: string[] = [];
    let exact = false;
    let limit = Infinity;
    const order: OptionsRead["order"] = [];
    const execute = () => {
      const read = { columns: [...columns], exact, limit, order: [...order] };
      reads.push(read);
      const control = state.control;
      if (control.throws) throw new Error(OPTIONS_PRIVATE);
      if (Object.hasOwn(control, "response")) return control.response;
      const rows = [...state.rows].sort((left, right) => {
        for (const item of order) {
          const a = left[item.column],
            b = right[item.column];
          if (typeof a === "string" && typeof b === "string" && a !== b) {
            return (a < b ? -1 : 1) * (item.ascending ? 1 : -1);
          }
        }
        return 0;
      });
      const selected = rows
        .slice(0, Math.min(limit, control.cap ?? Infinity))
        .map((row) =>
          Object.fromEntries(
            columns
              .filter((column) => Object.hasOwn(row, column))
              .map((column) => [column, row[column]]),
          ),
        );
      if (control.respond) return control.respond(read, selected, rows.length);
      return { data: selected, error: null, ...(exact ? { count: rows.length } : {}) };
    };
    const mutation = (operation: string, value?: unknown): never => {
      writes.push({ operation, value });
      throw new Error("Unexpected sports mutation");
    };
    const builder: Query = {
      select(value, options) {
        columns = value.split(",").map((column) => column.trim());
        exact = options.count === "exact";
        return builder;
      },
      order(column, options) {
        order.push({ column, ascending: options.ascending });
        return builder;
      },
      limit(value) {
        limit = value;
        return builder;
      },
      then(resolve, reject) {
        return Promise.resolve().then(execute).then(resolve, reject);
      },
      insert(value) {
        return mutation("insert", value);
      },
      update(value) {
        return mutation("update", value);
      },
      delete() {
        return mutation("delete");
      },
    };
    return builder;
  }
  const client: SessionOptionsReadClient = {
    from(table) {
      if (table !== "sports") throw new Error("Unexpected session options table");
      return query();
    },
  };
  return { state, client, reads, writes };
}
