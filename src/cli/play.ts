import { createInterface } from "node:readline";
import { loadContentOrExit } from "../content/load.ts";
import { createEngine } from "../engine/engine.ts";
import { formatText } from "../engine/text.ts";

/** 화면 없이 터미널에서 대본을 읽어보는 도구. 모든 유료 요소가 열린 상태로 시작한다. */
const content = loadContentOrExit();
const engine = createEngine(content);
const account = { unlocks: content.unlockables.map((u) => u.id), clearedEndings: content.endings.map((e) => e.id) };
const names = new Map(content.characters.map((c) => [c.id, c.name]));
const input = createInterface({ input: process.stdin });
const lines = input[Symbol.asyncIterator]();
async function ask(prompt: string): Promise<string> {
  process.stdout.write(prompt);
  const { value, done } = await lines.next();
  if (done) process.exit(0);
  return value;
}
const player = (await ask("주인공 이름 (기본: 서우) > ")).trim() || "서우";
const t = (text: string) => formatText(text, player);

async function pick(labels: string[]): Promise<number> {
  labels.forEach((l, i) => console.log(`  ${i + 1}. ${l}`));
  for (;;) {
    const n = Number(await ask("> "));
    if (Number.isInteger(n) && n >= 1 && n <= labels.length) return n - 1;
  }
}

let state = engine.newGame();
try {
  for (;;) {
    const view = engine.view(state, account);
    if (view.type === "line") {
      const s = view.step;
      if ("say" in s) console.log(`\n[${names.get(s.who)}${s.face ? ` · ${s.face}` : ""}] ${t(s.say)}`);
      else if ("think" in s) console.log(`\n(${t(s.think)})`);
      else if ("narr" in s) console.log(`\n${t(s.narr)}`);
      else console.log(`\n<${"cg" in s ? `CG: ${s.cg}` : `효과음: ${s.sfx}`}>`);
      await ask("");
      state = engine.advance(state);
    } else if (view.type === "choice") {
      console.log();
      state = engine.choose(state, view.options[await pick(view.options.map((o) => t(o.text)))]!.id, account);
    } else if (view.type === "routeSelect") {
      console.log("\n누구의 이야기를 따라갈까요?");
      const i = await pick(view.routes.map((r) => names.get(r.characterId)!));
      state = engine.selectRoute(state, view.routes[i]!.characterId, account);
    } else if (view.type === "nightEnd") {
      const summary = Object.entries(state.affinity).map(([c, v]) => `${names.get(c)} ${v}`).join(", ");
      console.log(`\n── ${view.night}번째 밤이 끝났습니다 (호감도: ${summary}) ──`);
      state = engine.advance(state);
    } else {
      console.log(`\n★ ${view.ending.title}`);
      break;
    }
  }
} catch (e) {
  console.log(`\n여기까지예요. ${(e as Error).message}`);
}
input.close();
