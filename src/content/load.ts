import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { z } from "zod";
import { Common, More } from "../story/more.ts";
import { parseStory } from "../story/parse.ts";
import type { Story } from "../story/parse.ts";

export const ROOT = join(import.meta.dirname, "../..");
const FACES = 7;

const Text = z.string().trim().min(1);
const Id = z.string().regex(/^[a-z][a-z0-9_]*$/, "id는 영문 소문자로 시작하고 소문자·숫자·_만 쓸 수 있어요");

const Game = z.strictObject({
  title: Text,
  affinity: z.strictObject({
    max: z.literal(100, "게임 화면이 100을 기준으로 만들어져 있어요"),
    reunion: z.number().int().min(1).max(100),
    hearts: z.number().int().min(1),
    choicePoints: z.array(z.number().int().min(1)).length(3),
  }),
  commonEpisodes: z
    .array(z.strictObject({ number: z.number().int(), title: Text }))
    .refine((l) => l.map((e) => e.number).join() === "1,2,10", "1, 2, 10화가 순서대로 있어야 해요"),
});

const Character = z.strictObject({
  id: Id,
  name: Text,
  age: z.number().int().min(20, "공략 인물은 20세 이상이어야 해요"),
  role: Text,
  look: Text,
  arc: Text,
  summary: Text,
  line: Text,
});

const Ending = z.strictObject({ reunion: Text, companion: Text, farewell: Text });
const Album = z.strictObject({ faces: z.array(Text).length(FACES), scenes: z.array(Text).length(4) });
const Unlockable = z.strictObject({ id: Id, kind: z.enum(["route", "choice"]), name: Text, priceGems: z.number().int().min(1) });
/** 실제 판매가는 스토어 콘솔이 기준이고 priceKrw는 기획가다. */
const Product = z.strictObject({
  id: z.string().regex(/^[a-z][a-z0-9._]*$/),
  name: Text,
  paidGems: z.number().int().min(1),
  bonusGems: z.number().int().min(0),
  priceKrw: z.number().int().min(100),
});

export interface Content {
  game: z.infer<typeof Game>;
  characters: z.infer<typeof Character>[];
  endings: { id: string; character: string; type: string; title: string }[];
  /** 배열 순서가 곧 게임의 그림 번호 */
  pictures: { id: string; character: string | null; title: string }[];
  /** 1~10화와 재회 뒤 11~13화 */
  episodes: { id: string; route: string; number: number; title: string }[];
  album: z.infer<typeof Album>;
  common: Common;
  /** 인물 순서대로 3~9화 */
  stories: Story[];
  /** 인물 순서대로 10화·결말·두 번째 생·일상·연락 */
  mores: More[];
  unlockables: z.infer<typeof Unlockable>[];
  products: z.infer<typeof Product>[];
}

/** content/와 story/를 읽어 검사한다. 문제가 있으면 파일별로 모아 한 번에 알려준다. */
export function loadContent(root = ROOT): Content {
  const errors: string[] = [];
  function read<T>(name: string, schema: z.ZodType<T>, folder = "content"): T {
    try {
      const result = schema.safeParse(parse(readFileSync(join(root, folder, name), "utf8")));
      if (result.success) return result.data;
      errors.push(`${name}\n${z.prettifyError(result.error)}`);
    } catch (e) {
      errors.push(`${name}\n${(e as Error).message}`);
    }
    return undefined as T; // errors가 있으면 아래에서 throw하므로 밖으로 나가지 않는다
  }
  const stop = () => {
    if (errors.length) throw new Error(`콘텐츠 오류 ${errors.length}건\n\n${errors.join("\n\n")}`);
  };

  const game = read("game.yaml", Game);
  const characters = read("characters.yaml", z.array(Character).length(4));
  const endingTitles = read("endings.yaml", z.record(Id, Ending));
  const album = read("album.yaml", Album);
  const unlockables = read("unlockables.yaml", z.array(Unlockable));
  const products = read("products.yaml", z.array(Product));
  const common = read("common.yaml", Common, "story");
  stop();

  for (const c of characters) if (!endingTitles[c.id]) errors.push(`endings.yaml\n${c.name}의 결말이 없어요`);
  for (const id of Object.keys(endingTitles)) if (!characters.some((c) => c.id === id)) errors.push(`endings.yaml\n없는 인물 ${id}`);
  const names = characters.map((c) => c.name);
  const mores = characters.map((c) => read(`${c.id}-more.yaml`, More, "story"));
  const stories: Story[] = [];
  for (const c of characters) {
    try {
      stories.push(parseStory(readFileSync(join(root, "story", `${c.id}.txt`), "utf8"), c.name, game.affinity.choicePoints, game.affinity.hearts));
    } catch (e) {
      errors.push(`story/${c.id}.txt\n${(e as Error).message}`);
    }
  }
  for (const [what, ids] of [
    ["인물 이름", names],
    ["인물 id", characters.map((c) => c.id)],
    ["상품 id", products.map((p) => p.id)],
    ["해금 id", unlockables.map((u) => u.id)],
  ] as const) {
    if (new Set(ids).size !== ids.length) errors.push(`${what}가 겹쳐요`);
  }
  stop();

  const pad = (n: number) => String(n).padStart(2, "0");
  return {
    game,
    characters,
    album,
    common,
    stories,
    mores,
    unlockables,
    products,
    endings: characters.flatMap((c) =>
      Object.entries(endingTitles[c.id]!).map(([type, title]) => ({ id: `${c.id}_${type}`, character: c.id, type, title })),
    ),
    pictures: [
      ...characters.flatMap((c) => album.faces.map((face, i) => ({ id: `${c.id}_${i}`, character: c.id, title: `${c.name} · ${face}` }))),
      ...album.scenes.map((title, i) => ({ id: `scene_${i}`, character: null, title })),
    ],
    episodes: [
      ...game.commonEpisodes.map((e) => ({ id: `common_${pad(e.number)}`, route: "common", ...e })),
      ...characters.flatMap((c, r) => [
        ...stories[r]!.titles.map((title, i) => ({ number: i + 3, title })),
        ...mores[r]!.secondLife.map(({ title }, i) => ({ number: i + 11, title })),
      ].map((e) => ({ id: `${c.id}_${pad(e.number)}`, route: c.id, ...e }))),
    ],
  };
}

/** CLI용: 오류를 개발자용 스택 없이 보여주고 끝낸다. */
export function loadContentOrExit(): Content {
  try {
    return loadContent();
  } catch (e) {
    console.error((e as Error).message);
    process.exit(1);
  }
}

export function sha256(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}
