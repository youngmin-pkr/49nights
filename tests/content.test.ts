import assert from "node:assert/strict";
import { test } from "node:test";
import { loadContent } from "../src/content/load.ts";
import type { Content } from "../src/content/schema.ts";
import { validate } from "../src/content/validate.ts";
import { miniContent } from "./mini.ts";

test("실제 콘텐츠에 오류가 없다", () => {
  assert.deepEqual(validate(loadContent()).errors, []);
});

test("완성된 콘텐츠는 출시 검사까지 통과한다", () => {
  const r = validate(miniContent());
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.releaseBlockers, []);
});

function problems(change: (c: Content) => void) {
  const c = miniContent();
  change(c);
  const r = validate(c);
  return { errors: r.errors.join("\n"), blockers: r.releaseBlockers.join("\n") };
}
const scene = (c: Content) => c.episodes[0]!.scenes[0]!;
const options = (c: Content) => {
  const step = scene(c).steps[1]!;
  if (!("choice" in step)) throw new Error();
  return step.options;
};

const cases: [string, (c: Content) => void, RegExp][] = [
  ["없는 플래그", (c) => (options(c)[0]!.effects = { setFlags: ["typo"] }), /플래그 'typo'/],
  ["없는 캐릭터", (c) => scene(c).steps.push({ say: "안녕", who: "zz" }), /캐릭터 'zz'/],
  ["없는 표정", (c) => scene(c).steps.push({ say: "안녕", who: "a", face: "angry" }), /'angry' 표정/],
  ["없는 배경", (c) => (scene(c).bg = "zz"), /bg 에셋 'zz'/],
  ["종류가 다른 에셋", (c) => (scene(c).bg = "img"), /bg 에셋 'img'/],
  ["없는 장면으로 이동", (c) => (scene(c).next = "zz"), /없는 장면 'zz'/],
  ["닿지 않는 장면", (c) => delete options(c)[1]!.goto, /아무 데서도 오지 않는/],
  ["끝나지 않는 에피소드", (c) => { scene(c).next = "s1"; c.episodes[0]!.scenes[1]!.next = "s1"; c.episodes[0]!.scenes[1]!.steps = [{ narr: "." }]; }, /끝나지 않아요/],
  ["막히는 선택지", (c) => { options(c)[0]!.when = { flags: ["nice"] }; options(c)[1]!.when = { flags: ["nice"] }; }, /조건 없는 무료 옵션/],
  ["무료 루트 없음", (c) => (c.characters[0]!.route.unlock = "route_b"), /무료로 갈 수 있는 루트/],
  ["조건 없는 마지막 엔딩 없음", (c) => (c.endings[1]!.when = { affinityMin: { a: 10 } }), /마지막 엔딩은 조건이 없어야/],
  ["잘못된 이름 표시", (c) => scene(c).steps.push({ narr: "{nmae}" }), /잘못된 치환 표시/],
  ["중복 id", (c) => c.cgs.push(c.cgs[0]!), /CG id 중복/],
];
for (const [name, change, expected] of cases) {
  test(`오류로 잡는다: ${name}`, () => assert.match(problems(change).errors, expected));
}

const blockers: [string, (c: Content) => void, RegExp][] = [
  ["빠진 대본", (c) => c.episodes.pop(), /c 루트: 대본 1개가 없어요/],
  ["초안 대본", (c) => (c.episodes[0]!.status = "draft"), /아직 draft/],
  ["임시 에셋", (c) => (c.assets[0]!.status = "placeholder"), /임시\(placeholder\)/],
  ["출처 없는 에셋", (c) => delete c.assets[0]!.license, /출처·라이선스/],
  ["볼 수 없는 엔딩", (c) => (c.endings[0]!.when = { affinityMin: { a: 999 } }), /엔딩 a_happy/],
  ["쓰이지 않는 유료 해금", (c) => c.unlockables.push({ id: "ghost", kind: "choice", name: "g", priceGems: 1 }), /ghost/],
];
for (const [name, change, expected] of blockers) {
  test(`출시를 막는다: ${name}`, () => {
    const r = problems(change);
    assert.equal(r.errors, "");
    assert.match(r.blockers, expected);
  });
}
