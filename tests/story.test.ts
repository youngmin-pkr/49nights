import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { loadContent, ROOT } from "../src/content/load.ts";
import { parseStory } from "../src/story/parse.ts";
import { patchGame, unusedVoices } from "../src/story/patch.ts";

const content = loadContent();
const { reunion, choicePoints, hearts } = content.game.affinity;

test("인물 4명, 결말 12개, 앨범 32장이 게임의 번호 순서와 맞는다", () => {
  assert.deepEqual(content.characters.map((c) => [c.name, c.age]), [["무진", 30], ["이안", 28], ["서율", 27], ["하람", 23]]);
  assert.equal(content.endings.length, 12);
  assert.equal(content.endings[5]!.id, "ian_farewell");
  assert.equal(content.pictures.length, 32);
  assert.equal(content.pictures[7]!.id, "ian_0");
  assert.equal(content.pictures[28]!.title, "스물다섯 번째 생일");
  assert.equal(content.episodes.length, 3 + 4 * 10);
});

test("고백은 선택에 따라 재회도, 작별도 될 수 있다", () => {
  const sum = (pick: (g: number[]) => number) => 10 + 7 * pick(choicePoints); // 2화에서 고른 상대 +10
  assert.ok(sum((g) => Math.max(...g)) >= reunion);
  // 1·2화 첫 답(+5씩)과 메시지 2통(+2씩), 통화 4번(+3씩)을 모두 받아도 늘 낮은 답만 고르면 작별이다
  assert.ok(sum((g) => Math.min(...g)) + 10 + 4 + 12 < reunion);
});

test("높은 점수의 답이 늘 같은 자리에 있지 않다", () => {
  for (const story of content.stories) {
    const places = Object.values(story.eps).flat().filter((z) => z.g).map((z) => z.g!.indexOf(Math.max(...z.g!)));
    assert.equal(new Set(places).size, 3, places.join());
    const hearts = new Set(story.hearts.map((t) => story.tags[t]![2]));
    assert.equal(hearts.size, 2, "♥ 답이 늘 같은 자리에 있어요");
  }
});

test("대본의 실수를 줄 번호와 함께 알려준다", () => {
  const text = readFileSync(join(ROOT, "story/ian.txt"), "utf8");
  const broken = (from: string, to: string) => {
    assert.ok(text.includes(from));
    return () => parseStory(text.replace(from, () => to), "이안", choicePoints, hearts);
  };
  assert.throws(broken("이안 웃음: 나처럼", "이안 우쭐: 나처럼"), /^Error: 10줄: 모르는 표정 우쭐/);
  assert.throws(broken("나: 이거 지워져?", "누구: 이거 지워져?"), /모르는 화자 누구/);
  assert.throws(broken("+8 =steal", "+12 =steal"), /3화 점수는 13·8·3/);
  assert.throws(broken("~ask 이안 |", "~asks 이안 |"), /없는 선택 표시 asks/);
  assert.throws(broken("+8 =steal", "+8 =steal ♥"), /기억되는 선택에만/);
  assert.throws(broken("~ask 이안 |", "~burn 이안 |"), /아직 고르지 않은 선택/);
});

test("원본이 아닌 파일에는 대본을 넣지 않는다", () => {
  assert.throws(() => patchGame("<html></html>", content), /바꿀 곳을 0번/);
});

test("원본 게임에 대본이 들어간다", { skip: !existsSync(process.env.GAME_HTML ?? "") && "GAME_HTML에 원본 경로를 넣으면 검사해요" }, () => {
  const original = readFileSync(process.env.GAME_HTML!, "utf8");
  const html = patchGame(original, content);
  const dropped = readFileSync(join(ROOT, "story/dropped-voices.txt"), "utf8").trim().split("\n");
  assert.deepEqual(unusedVoices(original, content), dropped);
  const art = patchGame(original, content, [null, Array(7).fill("data:image/webp;base64,NEW")]);
  assert.equal(art.split("base64,NEW").length - 1, 8); // 표정 7장과 눈 깜박임 자리
  assert.ok(html.includes("ages=[30,28,27,23]"));
});
