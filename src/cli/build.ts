import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadContentOrExit, sha256 } from "../content/load.ts";
import type { Content } from "../content/schema.ts";
import { validate } from "../content/validate.ts";

/**
 * build/content.json  게임 클라이언트가 읽는 데이터 묶음
 * build/script.ko.csv 번역·성우 녹음·교정용 대사표 (엑셀에서 바로 열림)
 */
const content = loadContentOrExit();
const { errors } = validate(content);
if (errors.length) {
  console.error(`오류가 있어 빌드하지 않았어요. npm run content:check로 확인하세요.\n${errors.join("\n")}`);
  process.exit(1);
}

const outDir = join(import.meta.dirname, "../../build");
mkdirSync(outDir, { recursive: true });
const hash = sha256(content);
writeFileSync(join(outDir, "content.json"), JSON.stringify({ hash, content: forClient(content) }));

const rows = scriptRows(content);
const cell = (v: string) => `"${v.replaceAll('"', '""')}"`;
const csv = [["key", "speaker", "face", "text"], ...rows].map((r) => r.map(cell).join(",")).join("\r\n");
writeFileSync(join(outDir, "script.ko.csv"), `\uFEFF${csv}\r\n`);
console.log(`content.json (${hash.slice(0, 12)}), script.ko.csv (${rows.length}줄)를 build/에 만들었어요`);

/** 기획 메모(비밀 설정, 엔딩 줄거리)는 스포일러라 클라이언트 묶음에서 뺀다. */
function forClient(c: Content) {
  return {
    ...c,
    game: { ...c.game, flags: [] },
    characters: c.characters.map(({ secret: _secret, voice: _voice, ...rest }) => rest),
    endings: c.endings.map(({ summary: _summary, ...rest }) => rest),
  };
}

/** 키는 원문에서 만든다. 줄을 끼워 넣어도 유지되고, 원문이 바뀌면 키도 바뀌어 재번역 대상이 드러난다. */
function scriptRows(c: Content): string[][] {
  const seen = new Set<string>();
  const rows: string[][] = [];
  for (const ep of c.episodes) {
    for (const scene of ep.scenes) {
      const add = (speaker: string, face: string, text: string) => {
        const key = `${ep.id}.${scene.id}.${createHash("sha256").update(`${speaker}|${text}`).digest("hex").slice(0, 8)}`;
        if (!seen.has(key)) rows.push([key, speaker, face, text]);
        seen.add(key);
      };
      for (const step of scene.steps) {
        if ("narr" in step) add("narration", "", step.narr);
        else if ("think" in step) add("heroine", "", step.think);
        else if ("say" in step) add(step.who, step.face ?? "", step.say);
        else if ("choice" in step) for (const o of step.options) add("choice", "", o.text);
      }
    }
  }
  return rows;
}
