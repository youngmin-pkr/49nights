import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadContentOrExit, ROOT } from "../content/load.ts";
import { FACE_NAMES } from "../story/parse.ts";
import type { Line } from "../story/parse.ts";

/** 녹음·교정·번역용 대사표 build/script.csv (엑셀에서 바로 열림) */
const { characters, stories } = loadContentOrExit();
const rows = [["인물 편", "화", "화자", "표정", "나오는 조건", "글"]];
stories.forEach((story, r) => {
  const add = (where: string, lines: Line[]) => {
    for (const z of lines) {
      const when = z.if ? `선택: ${z.if}` : z.on ? `답변 ${z.on[1] + 1}` : "";
      rows.push([characters[r]!.name, where, z.o ? "질문" : (z.w ?? "지문"), z.f === undefined ? "" : FACE_NAMES[z.f]!, when, z.x]);
      z.o?.forEach((o, i) => rows.push([characters[r]!.name, where, `답변 ${i + 1}`, "", "", o]));
    }
  };
  for (const [e, lines] of Object.entries(story.eps)) add(`${Number(e) + 1}화`, lines);
  add("10화", story.ten);
  story.ends.forEach((lines, i) => add(`결말 ${["재회", "동행", "작별"][i]}`, lines));
  add("두 번째 생 1화", story.after);
});
mkdirSync(join(ROOT, "build"), { recursive: true });
writeFileSync(join(ROOT, "build/script.csv"), `\uFEFF${rows.map((r) => r.map((v) => `"${v.replaceAll('"', '""')}"`).join(",")).join("\r\n")}\r\n`);
console.log(`build/script.csv에 ${rows.length - 1}줄을 적었어요`);
