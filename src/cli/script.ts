import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadContentOrExit, ROOT } from "../content/load.ts";
import { FACE_NAMES } from "../story/parse.ts";
import type { Line } from "../story/parse.ts";

/** 녹음·교정·번역용 대사표 build/script.csv (엑셀에서 바로 열림) */
const { characters, stories, mores, common } = loadContentOrExit();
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

  const more = mores[r]!;
  const name = characters[r]!.name;
  const row = (where: string, who: string, text: string, face = "", when = "") => rows.push([name, where, who, face, when, text]);
  row("10화", name, more.lastNight.fear, "눈물");
  row("10화", name, more.lastNight.confession, "달빛", "재회 호감도 이상");
  row("10화", "답변 2", more.lastNight.companionAnswer);
  row("결말 동행", "지문", more.endings.companion);
  row("결말 작별", "지문", more.endings.farewell);
  more.secondLife.forEach((z, i) => {
    const where = `두 번째 생 ${i + 1}화`;
    row(where, "지문", z.intro);
    row(where, name, z.line);
    z.answers.forEach((a, j) => {
      row(where, `답변 ${j + 1}`, a.text);
      row(where, name, a.reply, a.face, `답변 ${j + 1}`);
    });
    row(where, "지문", z.outro);
  });
  row("일상", "지문", more.daily.first);
  for (const d of more.daily.dates) row("일상", name, d.line, "", d.place);
  for (const c of [...more.contacts, ...more.chats.map((c, i) => ({ when: `대화방 ${i + 1}`, ...c }))]) {
    row(c.when, name, c.text);
    c.answers.forEach((a, j) => {
      row(c.when, `답변 ${j + 1}`, a.text);
      row(c.when, name, a.reply, "", `답변 ${j + 1}`);
    });
  }
});
for (const [where, lines] of [["1화", common.episode1], ["2화", common.episode2]] as const) {
  for (const z of lines) {
    rows.push(["공통", where, z.who ?? "지문", "", "", z.text]);
    z.answers?.forEach((a, j) => rows.push(["공통", where, `답변 ${j + 1}`, "", "", a.text], ["공통", where, a.who, "", `답변 ${j + 1}`, a.reply]));
  }
}
const { opening, rule, notInLove, question, confess, farewell, reunion, confessionFailed } = common.episode10;
for (const text of [opening, rule, notInLove, question, confess, farewell, reunion, confessionFailed]) rows.push(["공통", "10화", "", "", "", text]);
mkdirSync(join(ROOT, "build"), { recursive: true });
writeFileSync(join(ROOT, "build/script.csv"), `\uFEFF${rows.map((r) => r.map((v) => `"${v.replaceAll('"', '""')}"`).join(",")).join("\r\n")}\r\n`);
console.log(`build/script.csv에 ${rows.length - 1}줄을 적었어요`);
