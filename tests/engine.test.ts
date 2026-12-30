import assert from "node:assert/strict";
import { test } from "node:test";
import { createEngine } from "../src/engine/engine.ts";
import type { Account, SaveState } from "../src/engine/engine.ts";
import { badTokens, formatText } from "../src/engine/text.ts";
import { miniContent } from "./mini.ts";

const nobody: Account = { unlocks: [], clearedEndings: [] };
const engine = createEngine(miniContent());

/** 한 밤을 주어진 선택으로 끝까지 진행 */
function night(state: SaveState, option: string): SaveState {
  for (;;) {
    const view = engine.view(state, nobody);
    if (view.type === "nightEnd") return state;
    state = view.type === "choice" ? engine.choose(state, option, nobody) : engine.advance(state);
  }
}
const toRouteSelect = (first: string, second: string) =>
  engine.advance(night(engine.advance(night(engine.newGame(), first)), second));

test("처음부터 해피엔딩까지 간다", () => {
  let s = toRouteSelect("warm", "cold");
  s = night(engine.selectRoute(s, "a", nobody), "warm");
  s = engine.advance(night(engine.advance(s), "warm"));
  const view = engine.view(s, nobody);
  assert.equal(view.type === "ending" && view.ending.id, "a_happy");
  assert.equal(s.affinity.a, 50, "호감도는 최대값을 넘지 않는다");
  assert.deepEqual(s.cgs, ["cg1", "cg2"], "본편 CG와 엔딩 CG가 모인다");
});

test("호감도가 낮으면 배드엔딩", () => {
  let s = engine.selectRoute(toRouteSelect("cold", "cold"), "a", nobody);
  s = engine.advance(night(engine.advance(night(s, "cold")), "cold"));
  const view = engine.view(s, nobody);
  assert.equal(view.type === "ending" && view.ending.id, "a_bad");
});

test("루트 선택: 유료는 잠기고, 숨김은 해피엔딩 뒤에 보이고, 갈 곳은 항상 있다", () => {
  const s = toRouteSelect("cold", "warm"); // a 0, b 20
  assert.deepEqual(engine.view(s, nobody), {
    type: "routeSelect",
    routes: [{ characterId: "a" }, { characterId: "b", locked: "route_b" }],
  });
  assert.throws(() => engine.selectRoute(s, "b", nobody), /구매가 필요/);
  assert.throws(() => engine.selectRoute(s, "c", nobody), /고를 수 없는/);
  assert.equal(engine.selectRoute(s, "b", { ...nobody, unlocks: ["route_b"] }).route, "b");

  const veteran: Account = { unlocks: [], clearedEndings: ["a_happy"] };
  const liked = { ...s, affinity: { ...s.affinity, c: 20 } };
  assert.equal(engine.selectRoute(liked, "c", veteran).route, "c");
});

test("진행 함수는 넘겨받은 상태를 바꾸지 않는다", () => {
  const s = engine.advance(engine.newGame());
  const before = structuredClone(s);
  engine.choose(s, "warm", nobody);
  engine.choose(s, "cold", nobody);
  assert.deepEqual(s, before);
});

test("선택지에서 넘기거나 없는 옵션을 고를 수 없다", () => {
  const s = engine.advance(engine.newGame());
  assert.throws(() => engine.advance(s), /선택지를 먼저/);
  assert.throws(() => engine.choose(s, "nope", nobody), /고를 수 없는/);
});

test("유료 선택지는 구매 전에 잠겨 있다", () => {
  const content = miniContent();
  const step = content.episodes[0]!.scenes[0]!.steps[1]!;
  if (!("choice" in step)) throw new Error();
  step.options[0]!.unlock = "vip";
  const e = createEngine(content);
  const s = e.advance(e.newGame());
  const view = e.view(s, nobody);
  assert.equal(view.type === "choice" && view.options[0]!.locked, "vip");
  assert.throws(() => e.choose(s, "warm", nobody), /구매가 필요/);
  assert.equal(e.choose(s, "warm", { ...nobody, unlocks: ["vip"] }).affinity.a, 20);
});

test("진행 중인 밤의 대본이 바뀌면 그 밤 처음으로, 효과가 두 번 쌓이지 않게 돌아간다", () => {
  const s = engine.advance(night(engine.newGame(), "warm")); // 2번째 밤 시작, a 20
  const content = miniContent();
  // 2번째 밤 선택 뒤에 한 줄 더 있어 밤이 끝나지 않은 상태를 만든다
  content.episodes[1]!.scenes[0]!.steps.push({ narr: "끝" });
  const v2 = createEngine(content);
  const mid = v2.choose(v2.advance(v2.resume(s)), "warm", nobody);
  assert.equal(mid.affinity.b, 20);
  assert.equal(v2.resume(mid), mid, "대본이 같으면 그대로");

  const back = engine.resume(mid);
  assert.equal(back.affinity.b, 0);
  assert.equal(back.affinity.a, 20);
  assert.deepEqual(back.choices.map((c) => c.episodeId), ["common-01"]);
  assert.equal(engine.view(back, nobody).type, "line");
});

test("이름의 받침에 맞춰 조사를 붙인다", () => {
  assert.equal(formatText("{name|은는} {name|이가} {name|아야}", "서우"), "서우는 서우가 서우야");
  assert.equal(formatText("{name|은는} {name|이가} {name|아야}", "하늘"), "하늘은 하늘이 하늘아");
  assert.equal(formatText("{name|으로} {name|이라고}", "하늘"), "하늘로 하늘이라고");
  assert.equal(formatText("{name|으로}", "지민"), "지민으로");
  assert.deepEqual(badTokens("{name} {nmae} {name|은}"), ["{nmae}", "{name|은}"]);
});
