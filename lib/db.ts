import { mkdirSync } from "node:fs";
import { SCHEMA } from "./schema.ts";
import { hashPassword } from "./password.ts";
import { normalizePhone } from "./phone.ts";

export type Query = <T = any>(sql: string, params?: unknown[]) => Promise<T[]>;
type Db = { q: Query; tx: <T>(fn: (q: Query) => Promise<T>) => Promise<T> };

/** Says what is wrong with a database link, or returns null. Names only the address, never the login in it. */
export function linkProblem(link: string) {
  if (/^postgres(ql)?:\/\//.test(link)) return null;
  let to = "is not a link";
  try { to = `leads to ${new URL(link).hostname || "no address"}`; } catch {}
  const later = /postgres(ql)?:\/\//.test(link) ? " (a postgresql:// link comes later in it: remove everything before that)" : "";
  return `DATABASE_URL must start with postgresql:// but it ${to}${later}`;
}

async function open(): Promise<Db> {
  let db: Db;
  if (process.env.DATABASE_URL) {
    const problem = linkProblem(process.env.DATABASE_URL);
    if (problem) throw new Error(problem);
    const { default: pg } = await import("pg");
    const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 10, connectionTimeoutMillis: 15_000 });
    pool.on("error", (e) => console.error("database connection dropped", e.message)); // a sleeping database closes idle connections; without this the site would crash
    db = {
      q: async (s, p) => (await pool.query(s, p)).rows,
      tx: async (fn) => {
        const c = await pool.connect();
        try {
          await c.query("BEGIN");
          const r = await fn(async (s, p) => (await c.query(s, p)).rows);
          await c.query("COMMIT");
          return r;
        } catch (e) { await c.query("ROLLBACK").catch(() => {}); throw e; } finally { c.release(); }
      },
    };
    await db.tx(async (q) => { await q("SELECT pg_advisory_xact_lock(724001)"); await q(SCHEMA); });
  } else {
    if (process.env.NODE_ENV === "production") throw new Error("DATABASE_URL is required in production");
    const { PGlite } = await import("@electric-sql/pglite");
    const dir = process.env.PGLITE_DIR ?? ".data/pg";
    if (!dir.startsWith("memory:")) mkdirSync(dir, { recursive: true });
    const lite = await PGlite.create(dir);
    await lite.exec(SCHEMA);
    db = {
      q: async (s, p) => (await lite.query(s, p as any[])).rows as any[],
      tx: (fn) => lite.transaction((t) => fn(async (s, p) => (await t.query(s, p as any[])).rows as any[])) as any,
    };
  }
  const phone = normalizePhone(process.env.ADMIN_PHONE ?? "");
  const password = process.env.ADMIN_PASSWORD ?? "";
  if (phone && password.length >= 8) {
    const [a] = await db.q("SELECT 1 FROM users WHERE role='admin'");
    if (!a) await db.q("INSERT INTO users(phone,name,password_hash,role) VALUES($1,$2,$3,'admin') ON CONFLICT DO NOTHING",
      [phone, process.env.ADMIN_NAME || "Teacher", await hashPassword(password)]);
  }
  return db;
}

const g = globalThis as { __db?: Promise<Db> };
const get = () => (g.__db ??= open().catch((e) => { g.__db = undefined; throw e; }));
export const q: Query = async (s, p) => (await get()).q(s, p);
/** Inside fn use only the query function it is given. */
export const tx = async <T,>(fn: (q: Query) => Promise<T>) => (await get()).tx(fn);
