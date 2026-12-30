import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import pg from "pg";
import { loadContent } from "../../src/content/load.ts";
import { migrate } from "../../src/db/migrate.ts";
import { seed } from "../../src/db/seed.ts";

/** DATABASE_URL 서버에 임시 데이터베이스를 만들어 검사하고 지운다. 기존 데이터는 건드리지 않는다. */
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL이 필요해요. 예: docker compose up -d 후 .env.example 참고");
const dbName = `nights49_test_${randomUUID().slice(0, 8)}`;
const testUrl = new URL(url);
testUrl.pathname = `/${dbName}`;

const admin = new pg.Client({ connectionString: url });
const db = new pg.Client({ connectionString: testUrl.href });
// 수익 모델이 정해지기 전이라 결제 검사에는 가상의 상품을 쓴다
const content = {
  ...loadContent(),
  products: [
    { id: "gems_100", name: "다이아 100개", paidGems: 100, bonusGems: 0, priceKrw: 2200 },
    { id: "gems_300", name: "다이아 300개", paidGems: 300, bonusGems: 20, priceKrw: 6600 },
  ],
  unlockables: [
    { id: "route_test", kind: "route" as const, name: "검사용 루트", priceGems: 300 },
    { id: "choice_test", kind: "choice" as const, name: "검사용 선택지", priceGems: 20 },
  ],
};
let hash: string;

before(async () => {
  await admin.connect();
  await admin.query(`CREATE DATABASE ${dbName}`);
  await db.connect();
  assert.equal((await migrate(db)).length, 5);
  hash = await seed(db, content);
});
after(async () => {
  await db.end();
  await admin.query(`DROP DATABASE IF EXISTS ${dbName}`);
  await admin.end();
});

const one = async (sql: string, args: unknown[] = [], client = db) => Object.values((await client.query(sql, args)).rows[0] ?? {})[0];

async function newUser(birth = "1998-03-01", active = true): Promise<string> {
  const id = (await one("INSERT INTO game.users (birth_date) VALUES ($1) RETURNING id", [birth])) as string;
  await db.query("INSERT INTO game.identities VALUES ('guest', $1, $2)", [id, id]);
  await db.query("INSERT INTO game.consents (user_id, kind, version, granted) VALUES ($1,'terms','1',true),($1,'privacy','1',true)", [id]);
  if (active) await db.query("SELECT game.activate_user($1)", [id]);
  return id;
}
const buy = (user: string, txn: string, product = "gems_300", client = db) =>
  one("SELECT game.grant_purchase($1,'google',$2,$3,'KRW',6600000000,false,now())", [user, txn, product], client);
const wallet = async (user: string) => (await db.query("SELECT paid, free FROM game.wallets WHERE user_id=$1", [user])).rows[0];

test("마이그레이션과 시드는 다시 실행해도 안전하다", async () => {
  assert.deepEqual(await migrate(db), []);
  assert.equal(await seed(db, content), hash);
  assert.equal(await one("SELECT count(*)::int FROM catalog.endings WHERE is_active"), content.endings.length);
});

test("콘텐츠에서 빠진 항목은 지우지 않고 비활성으로 바꾼다", async () => {
  await seed(db, { ...content, products: content.products.slice(1) });
  assert.equal(await one("SELECT is_active FROM catalog.products WHERE id='gems_100'"), false);
  await seed(db, content);
  assert.equal(await one("SELECT is_active FROM catalog.products WHERE id='gems_100'"), true);
});

test("가입: 필수 동의와 보호자 동의를 확인한다", async () => {
  const refused = (await one("INSERT INTO game.users (birth_date) VALUES ('1998-01-01') RETURNING id")) as string;
  await assert.rejects(db.query("SELECT game.activate_user($1)", [refused]), /required_consent_missing/);

  const year = new Date().getUTCFullYear();
  const minor = await newUser(`${year - 15}-06-01`, false);
  await assert.rejects(db.query("SELECT game.activate_user($1)", [minor]), /guardian_consent_required/);
  await db.query("INSERT INTO game.guardian_consents VALUES ($1,'phone','ref')", [minor]);
  await db.query("SELECT game.activate_user($1)", [minor]);

  const revoked = await newUser("1998-01-01", false);
  await db.query("INSERT INTO game.consents (user_id, kind, version, granted) VALUES ($1,'terms','1',false)", [revoked]);
  await assert.rejects(db.query("SELECT game.activate_user($1)", [revoked]), /required_consent_missing/);
});

test("결제: 같은 영수증은 동시에 와도 한 번만 지급한다", async () => {
  const user = await newUser();
  const second = new pg.Client({ connectionString: testUrl.href });
  await second.connect();
  try {
    const ids = await Promise.all([buy(user, "t1"), buy(user, "t1", "gems_300", second), buy(user, "t1")]);
    assert.equal(new Set(ids).size, 1);
  } finally {
    await second.end();
  }
  assert.deepEqual(await wallet(user), { paid: 300, free: 20 });
  await assert.rejects(buy(await newUser(), "t1"), /purchase_belongs_to_another/);
});

test("해금: 무상부터 쓰고, 두 번 사지지 않고, 가격이 바뀌면 멈춘다", async () => {
  const user = await newUser();
  const unlock = (price: number, item = "route_test") => one("SELECT game.buy_unlock($1,$2,$3)", [user, item, price]);
  await assert.rejects(unlock(300), /insufficient_gems/);
  await buy(user, "t2");
  await assert.rejects(unlock(299), /price_changed/);
  assert.equal(await unlock(300), true);
  assert.deepEqual(await wallet(user), { paid: 20, free: 0 });
  assert.equal(await unlock(300), false);
  assert.deepEqual(await wallet(user), { paid: 20, free: 0 });
});

test("환불: 한 번만 회수하고, 이미 쓴 만큼은 음수로 남아 쓸 수 없다", async () => {
  const user = await newUser();
  await buy(user, "t3");
  await db.query("SELECT game.buy_unlock($1,'route_test',300)", [user]);
  assert.equal(await one("SELECT game.refund_purchase('google','t3')"), true);
  assert.equal(await one("SELECT game.refund_purchase('google','t3')"), false);
  assert.deepEqual(await wallet(user), { paid: -280, free: 0 });
  await db.query("SELECT game.grant_free_gems($1,'reward','r1',100)", [user]);
  await assert.rejects(db.query("SELECT game.buy_unlock($1,'choice_test',20)", [user]), /insufficient_gems/);
});

test("보상은 같은 이름으로 한 번만 지급된다", async () => {
  const user = await newUser();
  const give = (n: number) => one("SELECT game.grant_free_gems($1,'reward','attendance:1',$2)", [user, n]);
  assert.equal(await give(10), true);
  assert.equal(await give(10), false);
  assert.deepEqual(await wallet(user), { paid: 0, free: 10 });
  await assert.rejects(give(-5), /invalid_grant/);
});

test("원장 합계는 잔액과 항상 같고, 원장은 고칠 수 없다", async () => {
  const { rows } = await db.query(`SELECT w.user_id FROM game.wallets w JOIN game.wallet_ledger l USING (user_id)
    GROUP BY w.user_id, w.paid, w.free HAVING sum(l.paid_delta) <> w.paid OR sum(l.free_delta) <> w.free`);
  assert.deepEqual(rows, []);
  await assert.rejects(db.query("UPDATE game.wallet_ledger SET paid_delta = 1"), /append-only/);
  await assert.rejects(db.query("DELETE FROM game.wallet_ledger"), /append-only/);
});

test("저장: 다른 기기의 저장을 덮어쓰지 않고, 앨범과 결말을 계정에 모은다", async () => {
  const user = await newUser();
  // 게임의 '저장 파일 내보내기'에 들어가는 data와 같은 모양
  const state = {
    seen: { 0: 1, 28: 1, 999: 1 }, ends: {}, chat: [[], [], [], []], log: [], cover: 0, name: "서우",
    run: { e: 0, l: 3, r: -1, h: [0, 0, 0, 0], a: [], c: [], v: 62, end: -1, extra: 0 } as Record<string, unknown>,
  };
  const save = (expected: number, slot = 1, s: unknown = state) =>
    one("SELECT game.write_save($1,$2,$3,$4,$5)", [user, slot, expected, hash, JSON.stringify(s)]);
  const row = async () => (await db.query("SELECT player_name, episode, character_id FROM game.saves WHERE user_id=$1 AND slot=1", [user])).rows[0];
  const ids = async (sql: string) => (await db.query({ text: sql, values: [user], rowMode: "array" })).rows.flat();

  assert.equal(await save(0), 1);
  assert.deepEqual(await row(), { player_name: "서우", episode: 1, character_id: null });
  assert.deepEqual(await ids("SELECT picture_id FROM game.user_pictures WHERE user_id=$1 ORDER BY 1"), ["mujin_0", "scene_0"]);
  assert.equal(await save(1), 2);
  await assert.rejects(save(1), /save_conflict/);
  await assert.rejects(save(0), /save_conflict/);
  await assert.rejects(save(0, 11), /slot_out_of_range/);
  assert.deepEqual(await one("SELECT state FROM game.saves WHERE user_id=$1 AND slot=1", [user]), state, "DB를 거쳐도 세이브가 그대로다");

  await save(2, 1, { ...state, ends: { 5: 1 }, run: { ...state.run, e: 9, r: 1, end: 2 } });
  assert.deepEqual(await row(), { player_name: "서우", episode: 10, character_id: "ian" });
  await save(3); // 새 이야기를 시작해도 모은 결말은 남는다
  assert.deepEqual(await ids("SELECT ending_id FROM game.user_endings WHERE user_id=$1"), ["ian_farewell"]);

  await assert.rejects(save(4, 1, { ...state, run: { ...state.run, e: 3, r: 7 } }), /invalid_state/);
  await assert.rejects(save(4, 1, { run: null }), /invalid_state/);
  assert.equal(await save(0, 2, { ...state, run: undefined }), 1, "이야기를 시작하기 전에도 저장된다");
});

test("탈퇴: 유예 뒤 개인정보와 기록을 지우고 결제 기록만 남긴다", async () => {
  const user = await newUser();
  await buy(user, "t4");
  await db.query("INSERT INTO game.events (user_id, name, client_version) VALUES ($1,'session_start','0.1.0')", [user]);
  await db.query("INSERT INTO game.support_tickets (user_id, category, body) VALUES ($1,'refund','환불'),($1,'bug','버그')", [user]);
  await db.query("SELECT game.request_deletion($1)", [user]);
  assert.equal(await one("SELECT game.purge_deleted_users()"), 0, "유예 중에는 지우지 않는다");

  await db.query("SELECT game.cancel_deletion($1)", [user]);
  await db.query("SELECT game.activate_user($1)", [user]);
  await db.query("SELECT game.request_deletion($1)", [user]);
  await db.query("UPDATE game.users SET deletion_requested_at = now() - interval '8 days' WHERE id=$1", [user]);
  assert.equal(await one("SELECT game.purge_deleted_users()"), 1);

  const left = async (table: string) => one(`SELECT count(*)::int FROM game.${table} WHERE user_id=$1`, [user]);
  for (const t of ["identities", "consents", "saves", "events"]) assert.equal(await left(t), 0, t);
  for (const t of ["purchases", "wallet_ledger", "support_tickets"]) assert.equal(await left(t), 1, t);
  assert.deepEqual((await db.query("SELECT status, birth_date FROM game.users WHERE id=$1", [user])).rows[0], { status: "deleted", birth_date: null });
  await assert.rejects(buy(user, "t5"), /user_not_found/);
});

test("API 역할은 재화를 직접 고칠 수 없고 함수로만 바꾼다", async () => {
  const user = await newUser();
  await db.query("SET ROLE nights49_api");
  try {
    const denied = [
      "UPDATE game.wallets SET paid = 99999",
      "INSERT INTO game.user_unlocks VALUES (gen_random_uuid(), 'route_test')",
      "UPDATE game.users SET status = 'active'",
      "UPDATE game.policies SET value = 0",
      "UPDATE catalog.unlockables SET price_gems = 1",
      "SELECT game.purge_deleted_users()",
    ];
    for (const sql of denied) await assert.rejects(db.query(sql), /permission denied/, sql);
    await buy(user, "t6");
    assert.equal(await one("SELECT game.buy_unlock($1,'choice_test',20)", [user]), true);
    await db.query("UPDATE game.purchases SET store_finished_at = now() WHERE store_txn_id='t6'");
  } finally {
    await db.query("RESET ROLE");
  }
});

test("game 스키마의 함수는 PUBLIC에 열려 있지 않다", async () => {
  const { rows } = await db.query(`SELECT p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'game' AND EXISTS (SELECT 1 FROM aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a WHERE a.grantee = 0)`);
  assert.deepEqual(rows, []);
});
