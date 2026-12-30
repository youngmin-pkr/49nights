import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadContentOrExit, ROOT } from "../content/load.ts";
import { patchGame } from "../story/patch.ts";

/** 원본 게임 HTML에 지금 대본을 넣어 build/에 만든다. */
const from = process.argv[2];
if (!from) {
  console.error("원본 게임 파일을 알려주세요. 예: npm run game:build -- Nights61.html");
  process.exit(1);
}
const content = loadContentOrExit();
try {
  const html = patchGame(readFileSync(from, "utf8"), content);
  mkdirSync(join(ROOT, "build"), { recursive: true });
  writeFileSync(join(ROOT, "build/Nights62.html"), html);
  console.log("build/Nights62.html을 만들었어요");
} catch (e) {
  console.error((e as Error).message);
  process.exit(1);
}
