import { z } from "zod";

/** content/ 폴더의 YAML 형식 정의. 오타를 바로 잡기 위해 모르는 항목은 모두 거부한다. */

const Id = z.string().regex(/^[a-z][a-z0-9_-]*$/, "id는 영문 소문자로 시작하고 소문자·숫자·_·-만 쓸 수 있어요");
const Text = z.string().trim().min(1);

export const Condition = z.strictObject({
  /** 호감도 조건. 예: { yunjae: 30 } = 윤재 호감도 30 이상 */
  affinityMin: z.record(Id, z.number().int()).optional(),
  /** 호감도 상한. 예: { yunjae: 29 } = 윤재 호감도 29 이하 */
  affinityMax: z.record(Id, z.number().int()).optional(),
  /** 모두 켜져 있어야 하는 플래그 */
  flags: z.array(Id).optional(),
  /** 하나라도 켜져 있으면 안 되는 플래그 */
  notFlags: z.array(Id).optional(),
});

export const Effects = z.strictObject({
  affinity: z.record(Id, z.number().int().min(-20).max(20)).optional(),
  setFlags: z.array(Id).optional(),
  clearFlags: z.array(Id).optional(),
});

export const ChoiceOption = z.strictObject({
  id: Id,
  text: Text,
  when: Condition.optional(),
  effects: Effects.optional(),
  /** 이동할 장면. 없으면 다음 줄로 이어진다. */
  goto: Id.optional(),
  /** 유료 선택지라면 unlockables.yaml의 id */
  unlock: Id.optional(),
});

export const Step = z.union([
  z.strictObject({ narr: Text }),
  z.strictObject({ think: Text }),
  z.strictObject({ say: Text, who: Id, face: Id.optional() }),
  z.strictObject({ cg: Id }),
  z.strictObject({ sfx: Id }),
  z.strictObject({ effects: Effects }),
  z.strictObject({ goto: Id, when: Condition.optional() }),
  z.strictObject({ choice: Id, options: z.array(ChoiceOption).min(2).max(4) }),
]);

export const Scene = z.strictObject({
  id: Id,
  bg: Id,
  bgm: Id.optional(),
  steps: z.array(Step).min(1),
  /** 다음 장면 id, 또는 에피소드 종료를 뜻하는 END */
  next: z.union([Id, z.literal("END")]),
});

export const Episode = z.strictObject({
  id: Id,
  night: z.number().int().min(1),
  /** common 또는 캐릭터 id */
  route: Id,
  title: Text,
  status: z.enum(["draft", "final"]),
  scenes: z.array(Scene).min(1),
});

export const Game = z.strictObject({
  title: Text,
  totalNights: z.number().int().min(1),
  /** 이 밤까지 공통 루트. 끝나면 캐릭터 루트를 고른다. */
  commonNights: z.number().int().min(1),
  affinity: z.strictObject({ min: z.number().int(), max: z.number().int(), start: z.number().int() }),
  weeks: z.array(z.strictObject({ id: Id, title: Text, from: z.number().int(), to: z.number().int(), theme: Text })),
  flags: z.array(z.strictObject({ id: Id, note: Text })),
});

export const Character = z.strictObject({
  id: Id,
  name: Text,
  /** 스토리 정책: 공략 캐릭터는 모두 성인 */
  age: z.number().int().min(20, "공략 캐릭터는 20세 이상이어야 해요"),
  role: Text,
  keywords: z.array(Text).min(1),
  summary: Text,
  secret: Text,
  voice: z.strictObject({ tone: Text, sample: Text }),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  /** 표정 이름 → 에셋 id. neutral은 필수. */
  faces: z.record(Id, Id),
  route: z.strictObject({
    /** 루트 선택지에 뜨는 데 필요한 호감도 */
    minAffinity: z.number().int(),
    /** 유료 루트라면 unlockables.yaml의 id */
    unlock: Id.optional(),
    /** 다른 캐릭터 몇 명의 해피엔딩을 봐야 열리는지 (0이면 처음부터) */
    hiddenUntilHappyEndings: z.number().int().min(0),
  }),
});

export const Ending = z.strictObject({
  id: Id,
  character: Id,
  type: z.enum(["happy", "normal", "bad"]),
  title: Text,
  /** 위에서부터 검사해 처음 맞는 엔딩으로 간다. 캐릭터별 마지막 엔딩은 조건이 없어야 한다. */
  when: Condition.optional(),
  summary: Text,
  cg: Id.optional(),
});

export const Cg = z.strictObject({ id: Id, title: Text, asset: Id, character: Id.optional() });

export const Asset = z.strictObject({
  id: Id,
  kind: z.enum(["bg", "sprite", "cg", "bgm", "sfx"]),
  file: Text,
  status: z.enum(["placeholder", "final"]),
  /** 출처·라이선스. final이면 필수. */
  license: Text.optional(),
});

export const Unlockable = z.strictObject({
  id: Id,
  kind: z.enum(["route", "choice"]),
  name: Text,
  priceGems: z.number().int().min(1),
});

/** 스토어에 등록할 인앱 상품. 실제 판매가는 스토어 콘솔이 기준이고 priceKrw는 기획가다. */
export const Product = z.strictObject({
  id: z.string().regex(/^[a-z][a-z0-9._]*$/),
  name: Text,
  paidGems: z.number().int().min(1),
  bonusGems: z.number().int().min(0),
  priceKrw: z.number().int().min(100),
});

export type Condition = z.infer<typeof Condition>;
export type Effects = z.infer<typeof Effects>;
export type Step = z.infer<typeof Step>;
export type ChoiceOption = z.infer<typeof ChoiceOption>;
export type Episode = z.infer<typeof Episode>;
export type Character = z.infer<typeof Character>;
export type Ending = z.infer<typeof Ending>;

export interface Content {
  game: z.infer<typeof Game>;
  characters: Character[];
  endings: Ending[];
  cgs: z.infer<typeof Cg>[];
  assets: z.infer<typeof Asset>[];
  unlockables: z.infer<typeof Unlockable>[];
  products: z.infer<typeof Product>[];
  episodes: Episode[];
}
