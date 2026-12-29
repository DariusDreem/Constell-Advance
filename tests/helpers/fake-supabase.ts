import type { SupabaseClient } from "@supabase/supabase-js";
import type { AccountUser } from "@/lib/constellation/types";
import { SCOPES, type Scope } from "@/lib/security/scopes";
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
 *   inside one user's sky (error 23503);
 * - the scopes of migration 0004: reading the sky needs sky:read, writing it
 *   sky:write (an insert is refused, an update or a delete changes nothing),
 *   and a session can only record the scopes of its own session_id.
 * `as(user, { rowLevelSecurity: false })` turns the policies off for one
 * client, as if they had been dropped by mistake: the services must then still
 * touch only the user's rows, through their own `user_id` filters.
 * - the function delete_account() of migration 0005, by `.rpc()`: it needs
 *   sky:write, and deletes the caller's account with every row it owns.
 * It does not run cascades or CHECK constraints: the services leave those to
 * the database, and these tests do not exercise them.
 *
 * Any query the services do not use throws, so the fake cannot silently
 * accept a call it does not understand.
 */

export type TableName =
  | "domains"
  | "hubs"
  | "stars"
  | "star_prerequisites"
  | "sky_settings"
  | "token_scopes";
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

interface Ordering {
  column: string;
  ascending: boolean;
}

/** One query as the services sent it, kept so tests can check what was written. */
export interface LoggedQuery {
  userId: string;
  table: TableName;
  operation: Operation;
  payload?: Row | Row[];
  filters: Filter[];
  /** Columns read, or sent back after a write (`.select(…)`). */
  columns?: string[];
  order?: Ordering[];
  /** `.maybeSingle()`: one row or null instead of a list. */
  single?: boolean;
}

interface Result {
  data: Row[] | Row | null;
  error: DbError | null;
}

/** Who sends a query: the user, the scopes and the Supabase session of its token. */
interface Caller {
  userId: string;
  scopes: readonly Scope[];
  sessionId: string | null;
  /** false: the policies are off, every row is visible and writable. */
  rowLevelSecurity: boolean;
}

const PRIMARY_KEYS: Record<TableName, string[]> = {
  domains: ["id"],
  hubs: ["id"],
  stars: ["id"],
  star_prerequisites: ["star_id", "prerequisite_id"],
  sky_settings: ["user_id"],
  token_scopes: ["session_id"],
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
export const MULTIPLE_ROWS: DbError = {
  code: "PGRST116",
  message: "JSON object requested, multiple rows returned",
};

/** What PostgREST answers when a function does not exist: its migration was not run. */
export const MISSING_FUNCTION: DbError = {
  code: "PGRST202",
  message: "Could not find the function in the schema cache",
};

export class FakeDatabase {
  private readonly tables: Record<TableName, Row[]> = {
    domains: [],
    hubs: [],
    stars: [],
    star_prerequisites: [],
    sky_settings: [],
    token_scopes: [],
  };
  private readonly failures: { table: TableName; operation: Operation; error: DbError }[] = [];
  /** Every query received, in order. */
  readonly log: LoggedQuery[] = [];
  /** Sessions closed through the client's `auth`: whose, with which token (null: the cookie). */
  readonly signOuts: { userId: string; token: string | null; scope: string }[] = [];
  /** Accounts deleted through delete_account(), in order. */
  readonly deletedAccounts: string[] = [];
  /** Error that the next call of a database function answers, if any. */
  private rpcError: DbError | null = null;
  /** Error that Supabase Auth answers to the next sign-out, if any. */
  private signOutError: { status: number; message: string } | null = null;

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

  /** Makes the next sign-out fail with `error` (Auth server down, session unknown…). */
  failNextSignOut(error: { status: number; message: string }): this {
    this.signOutError = error;
    return this;
  }

  /** Makes the next call of a database function fail with `error` (migration not run, network down…). */
  failNextRpc(error: DbError): this {
    this.rpcError = error;
    return this;
  }

  /** Runs a database function as `caller`: delete_account(), the only one the services call. */
  private rpc(name: string, args: unknown, caller: Caller): Promise<Result> {
    if (name !== "delete_account" || args !== undefined) {
      throw new Error(`Fake Supabase: .rpc("${name}") with these arguments is not supported.`);
    }
    const error = this.rpcError ?? (caller.scopes.includes("sky:write") ? null : RLS_VIOLATION);
    this.rpcError = null;
    if (error) return Promise.resolve(failure(error));
    // "on delete cascade" from auth.users: every table loses the rows of the account.
    for (const table of Object.keys(this.tables) as TableName[]) {
      this.tables[table] = this.tables[table].filter((row) => row.user_id !== caller.userId);
    }
    this.deletedAccounts.push(caller.userId);
    return Promise.resolve({ data: null, error: null });
  }

  /** Records a sign-out, or answers the error set by failNextSignOut. */
  private signOut(userId: string, token: string | null, scope: string) {
    const error = this.signOutError;
    this.signOutError = null;
    if (!error) this.signOuts.push({ userId, token, scope });
    return Promise.resolve({ data: null, error });
  }

  /** The queries that changed something (everything but reads). */
  writes(): LoggedQuery[] {
    return this.log.filter((query) => query.operation !== "select");
  }

  /**
   * A session for `user`: a client that sees the database through row level
   * security. By default it has every scope, like a session of the site.
   */
  as(
    user: AccountUser,
    {
      scopes = [...SCOPES],
      sessionId = null,
      rowLevelSecurity = true,
    }: { scopes?: Scope[]; sessionId?: string | null; rowLevelSecurity?: boolean } = {},
  ): SignedIn {
    const caller: Caller = { userId: user.id, scopes, sessionId, rowLevelSecurity };
    const client = {
      from: (table: TableName) => new FakeQuery(this, caller, table),
      rpc: (name: string, args?: unknown) => this.rpc(name, args, caller),
      // Supabase Auth's sign-out: by the session of the client (cookie), or by a token.
      auth: {
        signOut: ({ scope = "global" }: { scope?: string } = {}) => this.signOut(user.id, null, scope),
        admin: { signOut: (token: string, scope = "global") => this.signOut(user.id, token, scope) },
      },
    };
    return { supabase: client as unknown as SupabaseClient, user, scopes };
  }

  /** Runs one query. Called by FakeQuery when it is awaited. */
  execute(query: LoggedQuery, returning: string[] | null, caller: Caller): Result {
    this.log.push(query);
    const index = this.failures.findIndex(
      (failure) => failure.table === query.table && failure.operation === query.operation,
    );
    if (index >= 0) {
      const [failure] = this.failures.splice(index, 1);
      return { data: null, error: failure.error };
    }
    // The policies of migration 0004: the scope of the session decides what it may touch.
    const allowed =
      !caller.rowLevelSecurity ||
      query.table === "token_scopes" ||
      caller.scopes.includes(query.operation === "select" ? "sky:read" : "sky:write");
    switch (query.operation) {
      case "select": {
        const rows = allowed
          ? project(sortRows(this.visible(query, caller), query.order ?? []), returning)
          : [];
        if (!query.single) return { data: rows, error: null };
        return rows.length > 1 ? failure(MULTIPLE_ROWS) : { data: rows[0] ?? null, error: null };
      }
      case "insert":
      case "upsert":
        if (!allowed) return failure(RLS_VIOLATION);
        return this.insert(query, query.operation === "upsert", returning, caller);
      case "update":
        return allowed
          ? this.update(query, returning, caller)
          : { data: returning ? [] : null, error: null };
      case "delete":
        return allowed
          ? this.remove(query, returning, caller)
          : { data: returning ? [] : null, error: null };
    }
  }

  /**
   * Rows that match the filters and that row level security lets through: the
   * user's own, or every row when the policies are off.
   */
  private visible({ table, userId, filters }: LoggedQuery, caller: Caller): Row[] {
    return this.tables[table].filter(
      (row) =>
        (!caller.rowLevelSecurity || row.user_id === userId) &&
        filters.every((filter) => matches(row, filter)),
    );
  }

  private insert(query: LoggedQuery, upsert: boolean, returning: string[] | null, caller: Caller): Result {
    const { table, userId } = query;
    const rows = toArray(query.payload);
    const key = PRIMARY_KEYS[table];
    const planned: { row: Row; replaces: Row | undefined }[] = [];
    // All rows are checked before any is written: a statement succeeds or fails as a whole.
    for (const row of rows) {
      if (caller.rowLevelSecurity && row.user_id !== userId) return failure(RLS_VIOLATION);
      // token_scopes: a session records its own scopes, and only once (no update policy).
      if (table === "token_scopes" && (upsert || row.session_id !== caller.sessionId)) {
        return failure(RLS_VIOLATION);
      }
      const existing = this.tables[table].find((other) => key.every((k) => other[k] === row[k]));
      if (existing && !upsert) return failure(UNIQUE_VIOLATION);
      // ON CONFLICT DO UPDATE on another user's row is refused by the policy.
      if (caller.rowLevelSecurity && existing && existing.user_id !== userId) {
        return failure(RLS_VIOLATION);
      }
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

  private update(query: LoggedQuery, returning: string[] | null, caller: Caller): Result {
    const values = query.payload as Row;
    const targets = this.visible(query, caller);
    for (const target of targets) {
      if (!this.referencesExist(query.table, { ...target, ...values })) {
        return failure(FOREIGN_KEY_VIOLATION);
      }
    }
    for (const target of targets) Object.assign(target, values);
    return { data: returning ? project(targets, returning) : null, error: null };
  }

  private remove(query: LoggedQuery, returning: string[] | null, caller: Caller): Result {
    const targets = new Set(this.visible(query, caller));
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
  private readonly ordering: Ordering[] = [];
  private single = false;

  constructor(
    private readonly db: FakeDatabase,
    private readonly caller: Caller,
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

  /** Sorts a read; nulls come last, as in PostgreSQL's ascending order. */
  order(column: string, { ascending = true }: { ascending?: boolean } = {}): this {
    this.readOnly("order");
    this.ordering.push({ column, ascending });
    return this;
  }

  maybeSingle(): this {
    this.readOnly("maybeSingle");
    this.single = true;
    return this;
  }

  then<T1 = Result, T2 = never>(
    onfulfilled?: ((value: Result) => T1 | PromiseLike<T1>) | null,
    onrejected?: ((reason: unknown) => T2 | PromiseLike<T2>) | null,
  ): PromiseLike<T1 | T2> {
    const returning = this.operation === "select" ? (this.columns ?? ["*"]) : this.columns;
    const query: LoggedQuery = {
      userId: this.caller.userId,
      table: this.table,
      operation: this.operation,
      filters: [...this.filters],
      ...(this.payload === undefined ? {} : { payload: this.payload }),
      ...(returning ? { columns: returning } : {}),
      ...(this.ordering.length > 0 ? { order: [...this.ordering] } : {}),
      ...(this.single ? { single: true } : {}),
    };
    return Promise.resolve()
      .then(() => this.db.execute(query, returning, this.caller))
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

  private readOnly(method: string): void {
    if (this.operation !== "select") {
      throw new Error(`Fake Supabase: .${method}() is only supported on reads.`);
    }
  }
}

function sortRows(rows: Row[], ordering: Ordering[]): Row[] {
  return [...rows].sort((a, b) => {
    for (const { column, ascending } of ordering) {
      const left = a[column];
      const right = b[column];
      if (left === right) continue;
      if (left === null || left === undefined) return 1;
      if (right === null || right === undefined) return -1;
      const sign = (left as number | string) < (right as number | string) ? -1 : 1;
      return ascending ? sign : -sign;
    }
    return 0;
  });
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
