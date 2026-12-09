import type { SupabaseClient } from "@supabase/supabase-js";
import type { AccountUser } from "@/lib/constellation/types";
import type { SignedIn } from "@/lib/services/session";

/*
 * In-memory stand-in for the Supabase database, used to test lib/services
 * without a network or a real project.
 *
 * It reproduces only what the services rely on, as declared in
 * supabase/migrations/*.sql:
 * - row level security: a client acting as one user only reads, updates and
 *   deletes that user's rows, and can only insert rows that carry its user_id;
 * - primary keys (error 23505 when an id is taken, whoever owns it);
 * - the composite foreign keys (id, user_id), which keep every reference
 *   inside one user's sky (error 23503).
 * It does not run cascades or CHECK constraints: the services leave those to
 * the database, and these tests do not exercise them.
 *
 * Any query the services do not use throws, so the fake cannot silently
 * accept a call it does not understand.
 */

export type TableName = "domains" | "hubs" | "stars" | "star_prerequisites" | "sky_settings";
export type Operation = "select" | "insert" | "upsert" | "update" | "delete";
export type Row = Record<string, unknown>;

export interface DbError {
  code?: string;
  message: string;
}

type Filter =
  | { kind: "eq"; column: string; value: unknown }
  | { kind: "in"; column: string; values: unknown[] }
  | { kind: "notNull"; column: string };

/** One query as the services sent it, kept so tests can check what was written. */
export interface LoggedQuery {
  userId: string;
  table: TableName;
  operation: Operation;
  payload?: Row | Row[];
  filters: Filter[];
}

interface Result {
  data: Row[] | null;
  error: DbError | null;
}

const PRIMARY_KEYS: Record<TableName, string[]> = {
  domains: ["id"],
  hubs: ["id"],
  stars: ["id"],
  star_prerequisites: ["star_id", "prerequisite_id"],
  sky_settings: ["user_id"],
};

/** Composite foreign keys (column, user_id) → (id, user_id) of the migrations. */
const FOREIGN_KEYS: { table: TableName; column: string; references: TableName }[] = [
  { table: "domains", column: "hub_id", references: "hubs" },
  { table: "stars", column: "domain_id", references: "domains" },
  { table: "stars", column: "secondary_domain_id", references: "domains" },
  { table: "star_prerequisites", column: "star_id", references: "stars" },
  { table: "star_prerequisites", column: "prerequisite_id", references: "stars" },
];

export const RLS_VIOLATION: DbError = {
  code: "42501",
  message: "new row violates row-level security policy",
};
export const UNIQUE_VIOLATION: DbError = {
  code: "23505",
  message: "duplicate key value violates unique constraint",
};
export const FOREIGN_KEY_VIOLATION: DbError = {
  code: "23503",
  message: "insert or update violates foreign key constraint",
};

export class FakeDatabase {
  private readonly tables: Record<TableName, Row[]> = {
    domains: [],
    hubs: [],
    stars: [],
    star_prerequisites: [],
    sky_settings: [],
  };
  private readonly failures: { table: TableName; operation: Operation; error: DbError }[] = [];
  /** Every query received, in order. */
  readonly log: LoggedQuery[] = [];

  /** Adds rows directly, as if they were already in the database. */
  seed(table: TableName, rows: Row[]): this {
    this.tables[table].push(...rows.map((row) => ({ ...row })));
    return this;
  }

  /** All the rows of a table, whoever owns them (what an administrator would see). */
  rows(table: TableName): Row[] {
    return this.tables[table].map((row) => ({ ...row }));
  }

  /** Makes the next `operation` on `table` fail with `error` (network down, missing table…). */
  failNext(table: TableName, operation: Operation, error: DbError): this {
    this.failures.push({ table, operation, error });
    return this;
  }

  /** The queries that changed something (everything but reads). */
  writes(): LoggedQuery[] {
    return this.log.filter((query) => query.operation !== "select");
  }

  /** A session for `user`: a client that sees the database through row level security. */
  as(user: AccountUser): SignedIn {
    const client = { from: (table: TableName) => new FakeQuery(this, user.id, table) };
    return { supabase: client as unknown as SupabaseClient, user };
  }

  /** Runs one query. Called by FakeQuery when it is awaited. */
  execute(query: LoggedQuery, returning: string[] | null): Result {
    this.log.push(query);
    const index = this.failures.findIndex(
      (failure) => failure.table === query.table && failure.operation === query.operation,
    );
    if (index >= 0) {
      const [failure] = this.failures.splice(index, 1);
      return { data: null, error: failure.error };
    }
    switch (query.operation) {
      case "select":
        return { data: project(this.visible(query), returning), error: null };
      case "insert":
        return this.insert(query, false, returning);
      case "upsert":
        return this.insert(query, true, returning);
      case "update":
        return this.update(query, returning);
      case "delete":
        return this.remove(query, returning);
    }
  }

  /** Rows of the user that match the filters: what row level security lets through. */
  private visible({ table, userId, filters }: LoggedQuery): Row[] {
    return this.tables[table].filter(
      (row) => row.user_id === userId && filters.every((filter) => matches(row, filter)),
    );
  }

  private insert(query: LoggedQuery, upsert: boolean, returning: string[] | null): Result {
    const { table, userId } = query;
    const rows = toArray(query.payload);
    const key = PRIMARY_KEYS[table];
    const planned: { row: Row; replaces: Row | undefined }[] = [];
    // All rows are checked before any is written: a statement succeeds or fails as a whole.
    for (const row of rows) {
      if (row.user_id !== userId) return failure(RLS_VIOLATION);
      const existing = this.tables[table].find((other) => key.every((k) => other[k] === row[k]));
      if (existing && !upsert) return failure(UNIQUE_VIOLATION);
      // ON CONFLICT DO UPDATE on another user's row is refused by the policy.
      if (existing && existing.user_id !== userId) return failure(RLS_VIOLATION);
      const next = existing ? { ...existing, ...row } : { ...row };
      if (!this.referencesExist(table, next)) return failure(FOREIGN_KEY_VIOLATION);
      planned.push({ row: next, replaces: existing });
    }
    for (const { row, replaces } of planned) {
      if (replaces) Object.assign(replaces, row);
      else this.tables[table].push(row);
    }
    return { data: returning ? project(planned.map((p) => p.row), returning) : null, error: null };
  }

  private update(query: LoggedQuery, returning: string[] | null): Result {
    const values = query.payload as Row;
    const targets = this.visible(query);
    for (const target of targets) {
      if (!this.referencesExist(query.table, { ...target, ...values })) {
        return failure(FOREIGN_KEY_VIOLATION);
      }
    }
    for (const target of targets) Object.assign(target, values);
    return { data: returning ? project(targets, returning) : null, error: null };
  }

  private remove(query: LoggedQuery, returning: string[] | null): Result {
    const targets = new Set(this.visible(query));
    this.tables[query.table] = this.tables[query.table].filter((row) => !targets.has(row));
    return { data: returning ? project([...targets], returning) : null, error: null };
  }

  private referencesExist(table: TableName, row: Row): boolean {
    return FOREIGN_KEYS.filter((fk) => fk.table === table).every(({ column, references }) => {
      const value = row[column];
      if (value === null || value === undefined) return true;
      return this.tables[references].some(
        (target) => target.id === value && target.user_id === row.user_id,
      );
    });
  }
}

/** The chainable query builder the services see as `supabase.from(table)`. */
class FakeQuery implements PromiseLike<Result> {
  private operation: Operation = "select";
  private payload: Row | Row[] | undefined;
  private columns: string[] | null = null;
  private readonly filters: Filter[] = [];

  constructor(
    private readonly db: FakeDatabase,
    private readonly userId: string,
    private readonly table: TableName,
  ) {}

  /** A read, or, after a write, the columns of the written rows to send back. */
  select(columns = "*"): this {
    this.columns = columns.split(",").map((column) => column.trim());
    return this;
  }

  insert(rows: Row | Row[]): this {
    return this.write("insert", rows);
  }

  upsert(rows: Row | Row[]): this {
    return this.write("upsert", rows);
  }

  update(values: Row): this {
    return this.write("update", values);
  }

  delete(): this {
    return this.write("delete", undefined);
  }

  eq(column: string, value: unknown): this {
    this.filters.push({ kind: "eq", column, value });
    return this;
  }

  in(column: string, values: unknown[]): this {
    this.filters.push({ kind: "in", column, values });
    return this;
  }

  not(column: string, operator: string, value: unknown): this {
    if (operator !== "is" || value !== null) {
      throw new Error(`Fake Supabase: .not("${column}", "${operator}", …) is not supported.`);
    }
    this.filters.push({ kind: "notNull", column });
    return this;
  }

  then<T1 = Result, T2 = never>(
    onfulfilled?: ((value: Result) => T1 | PromiseLike<T1>) | null,
    onrejected?: ((reason: unknown) => T2 | PromiseLike<T2>) | null,
  ): PromiseLike<T1 | T2> {
    const query: LoggedQuery = {
      userId: this.userId,
      table: this.table,
      operation: this.operation,
      filters: [...this.filters],
      ...(this.payload === undefined ? {} : { payload: this.payload }),
    };
    const returning = this.operation === "select" ? (this.columns ?? ["*"]) : this.columns;
    return Promise.resolve()
      .then(() => this.db.execute(query, returning))
      .then(onfulfilled, onrejected);
  }

  private write(operation: Operation, payload: Row | Row[] | undefined): this {
    if (this.operation !== "select" || this.columns) {
      throw new Error("Fake Supabase: one write per query, before .select().");
    }
    this.operation = operation;
    this.payload = payload;
    return this;
  }
}

function matches(row: Row, filter: Filter): boolean {
  switch (filter.kind) {
    case "eq":
      return row[filter.column] === filter.value;
    case "in":
      return filter.values.includes(row[filter.column]);
    case "notNull":
      return row[filter.column] !== null && row[filter.column] !== undefined;
  }
}

function project(rows: Row[], columns: string[] | null): Row[] {
  if (!columns || columns.includes("*")) return rows.map((row) => ({ ...row }));
  return rows.map((row) => Object.fromEntries(columns.map((column) => [column, row[column] ?? null])));
}

function toArray(payload: Row | Row[] | undefined): Row[] {
  if (payload === undefined) return [];
  return Array.isArray(payload) ? payload : [payload];
}

function failure(error: DbError): Result {
  return { data: null, error };
}
