import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type pg from "pg";

export const MIGRATIONS_DIR = join(import.meta.dirname, "../../db/migrations");
const LOCK_KEY = 4949;

/** 아직 적용하지 않은 SQL을 번호순으로 적용한다. 이미 적용한 파일이 수정됐으면 멈춘다. */
export async function migrate(client: pg.Client, dir = MIGRATIONS_DIR): Promise<string[]> {
  const applied: string[] = [];
  await client.query("SELECT pg_advisory_lock($1)", [LOCK_KEY]);
  try {
    await client.query(
      "CREATE TABLE IF NOT EXISTS public.schema_migrations (name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())",
    );
    const { rows } = await client.query<{ name: string; checksum: string }>("SELECT name, checksum FROM public.schema_migrations");
    const done = new Map(rows.map((r) => [r.name, r.checksum]));
    for (const name of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
      const sql = readFileSync(join(dir, name), "utf8");
      const checksum = createHash("sha256").update(sql).digest("hex");
      const previous = done.get(name);
      if (previous === checksum) continue;
      if (previous) throw new Error(`${name}은 이미 적용된 파일이라 고칠 수 없어요. 새 번호로 파일을 추가하세요.`);
      try {
        await client.query("BEGIN");
        await client.query(sql);
        await client.query("INSERT INTO public.schema_migrations (name, checksum) VALUES ($1, $2)", [name, checksum]);
        await client.query("COMMIT");
      } catch (e) {
        await client.query("ROLLBACK");
        throw new Error(`${name} 적용 실패: ${(e as Error).message}`, { cause: e });
      }
      applied.push(name);
    }
  } finally {
    await client.query("SELECT pg_advisory_unlock($1)", [LOCK_KEY]);
  }
  return applied;
}
