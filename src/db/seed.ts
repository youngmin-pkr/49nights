import type pg from "pg";
import { sha256 } from "../content/load.ts";
import type { Content } from "../content/schema.ts";

type Row = { id: string } & Record<string, string | number | null>;

/** content/의 내용을 catalog 테이블에 맞춘다. 여러 번 실행해도 결과가 같고, 빠진 항목은 비활성으로 바꾼다. */
export async function seed(client: pg.Client, content: Content): Promise<string> {
  const hash = sha256(content);

  // 표·열 이름은 전부 이 파일의 상수다. 콘텐츠 값은 파라미터로만 들어간다.
  async function sync(table: string, rows: Row[]) {
    await client.query(`UPDATE catalog.${table} SET is_active = false WHERE is_active AND NOT (id = ANY($1))`, [rows.map((r) => r.id)]);
    for (const row of rows) {
      const cols = Object.keys(row);
      await client.query(
        `INSERT INTO catalog.${table} (${cols.join(", ")}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(", ")})
         ON CONFLICT (id) DO UPDATE SET ${cols.map((c) => `${c} = EXCLUDED.${c}`).join(", ")}, is_active = true`,
        Object.values(row),
      );
    }
  }

  await client.query("BEGIN");
  try {
    await client.query("SELECT pg_advisory_xact_lock(4950)");
    await sync("characters", content.characters.map((c, i) => ({ id: c.id, name: c.name, sort_order: i })));
    await sync("episodes", content.episodes.map((e) => ({ id: e.id, route: e.route, night: e.night, title: e.title })));
    await sync("endings", content.endings.map((e) => ({ id: e.id, character_id: e.character, type: e.type, title: e.title })));
    await sync("cgs", content.cgs.map((c) => ({ id: c.id, title: c.title, character_id: c.character ?? null })));
    await sync("unlockables", content.unlockables.map((u) => ({ id: u.id, kind: u.kind, name: u.name, price_gems: u.priceGems })));
    await sync("products", content.products.map((p) => ({ id: p.id, name: p.name, paid_gems: p.paidGems, bonus_gems: p.bonusGems, price_krw: p.priceKrw })));
    await client.query("INSERT INTO catalog.releases (content_hash) VALUES ($1) ON CONFLICT (content_hash) DO UPDATE SET last_seen_at = now()", [hash]);
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  }
  return hash;
}
