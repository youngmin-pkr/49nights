import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadContentOrExit, ROOT } from "../content/load.ts";
import { patchGame, unusedVoices } from "../story/patch.ts";

/** 원본 게임 HTML에 지금 대본을 넣어 build/에 만든다. */
const from = process.argv[2];
if (!from) {
  console.error("원본 게임 파일을 알려주세요. 예: npm run game:build -- Nights61.html");
  process.exit(1);
}
const content = loadContentOrExit();
try {
  const original = readFileSync(from, "utf8");
  const html = patchGame(original, content);
  const lost = unusedVoices(original, content);
  if (lost.length) console.warn(`주의: 글자가 바뀌어 음성이 나오지 않는 대사 ${lost.length}개\n${lost.map((t) => `  - ${t}`).join("\n")}`);
  mkdirSync(join(ROOT, "build"), { recursive: true });
  writeFileSync(join(ROOT, "build/Nights62.html"), html);
  console.log("build/Nights62.html을 만들었어요");
} catch (e) {
  console.error((e as Error).message);
  process.exit(1);
}
