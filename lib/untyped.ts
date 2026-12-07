// The Newspaper, Wrapped and Yearbook tables and functions are new, so the generated database types do not list them
// yet. This is the one place that says so: a small, honest wrapper that keeps the rest of the code typed.
// Replace it with the generated types after `supabase gen types` has run on the live database.
type Err = { message?: string; code?: string } | null;
export type Row = Record<string, unknown>;
type Res<T> = PromiseLike<{ data: T | null; error: Err }>;
export interface Q extends Res<Row[]> {
  select(cols: string, opts?: { count?: "exact"; head?: boolean }): Q;
  eq(col: string, v: unknown): Q;
  neq(col: string, v: unknown): Q;
  in(col: string, v: unknown[]): Q;
  gte(col: string, v: unknown): Q;
  lte(col: string, v: unknown): Q;
  order(col: string, o?: { ascending: boolean }): Q;
  limit(n: number): Q;
  insert(v: Row): PromiseLike<{ error: Err }>;
  maybeSingle(): Res<Row>;
}
export type Untyped = {
  rpc: <T = unknown>(fn: string, args?: Record<string, unknown>) => Res<T>;
  from: (table: string) => Q;
};
export const untyped = (supabase: unknown) => supabase as Untyped;
