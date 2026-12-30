/** story/<인물>.txt 대본을 읽어 게임이 쓰는 구조로 바꾸고 규칙을 검사한다. 형식은 docs/writing-guide.md 참고. */

/** 순서가 곧 그림 번호 */
export const FACE_NAMES = ["기본", "미소", "수줍음", "분노", "눈물", "웃음", "달빛"] as const;
const FACES: Record<string, number> = Object.fromEntries(FACE_NAMES.map((name, i) => [name, i]));
const SCENES: Record<string, number> = { 강변: 29 };
const OTHERS = ["나", "별이", "주인", "단속관", "할머니"];

/** 필드 이름이 짧은 것은 원본 게임 코드가 쓰는 이름을 그대로 따랐기 때문이다. */
export interface Line {
  /** 글 */
  x: string;
  /** 화자. 없으면 지문 */
  w?: string;
  /** 표정 번호 */
  f?: number;
  /** 특별 장면 그림 번호 */
  p?: number;
  /** 이 선택을 했을 때만 나온다 */
  if?: string;
  /** 바로 위 선택지의 [기억되는 선택인지, 답변 번호]일 때만 나온다 */
  on?: [number, number];
  /** 선택지 답변 */
  o?: string[];
  /** 답변별 점수 */
  g?: number[];
  /** 1이면 점수 없이 이야기에 남는 선택 */
  extra?: 1;
}

export interface Story {
  /** 3~9화 제목 */
  titles: string[];
  /** 화 번호 - 1 → 줄 목록 */
  eps: Record<number, Line[]>;
  /** 10화, 재회 첫 화에 끼워 넣는 줄 */
  ten: Line[];
  after: Line[];
  /** 결말(재회·동행·작별)별 추가 줄 */
  ends: [Line[], Line[], Line[]];
  /** 선택 표시 → [화 번호 - 1, 기억되는 선택인지, 답변 번호] */
  tags: Record<string, [number, number, number]>;
  /** 그의 상처를 이해한 답(♥)의 선택 표시. 있으면 재회에 필요하고, 호감도 숫자를 화면에서 숨긴다. */
  hearts: string[];
}

export function parseStory(text: string, name: string, points: number[], needed: number): Story {
  const titles: string[] = [];
  const eps: Record<number, Line[]> = {};
  const ten: Line[] = [];
  const after: Line[] = [];
  const ends: Story["ends"] = [[], [], []];
  const tags: Story["tags"] = {};
  const hearts: string[] = [];
  const uses: { tag: string; ep: number; line: number }[] = [];
  let ep = 0;
  let choice: Line | null = null;
  let option = -1;

  const fail = (line: number, message: string): never => {
    throw new Error(line ? `${line}줄: ${message}` : message);
  };

  function spoken(head: string, body: string, n: number): Line {
    if (head.startsWith("-")) {
      const scene = head.slice(1).replace(/[[\]]/g, "");
      if (!scene) return { x: body };
      return { x: body, p: SCENES[scene] ?? fail(n, `모르는 장면 ${scene}`) };
    }
    const [who = "", face, ...rest] = head.split(" ");
    if (rest.length || (who !== name && !OTHERS.includes(who))) fail(n, `모르는 화자 ${head}`);
    if (face && (who !== name || !(face in FACES))) fail(n, `모르는 표정 ${face}`);
    return who === name ? { x: body, w: who, f: face ? FACES[face] : 0 } : { x: body, w: who };
  }

  function line(raw: string, n: number): Line {
    const m = raw.match(/^(-(?:\[[^\]]+\])?) (.+)$/) ?? raw.match(/^([^:]+): (.+)$/) ?? fail(n, `읽을 수 없는 줄 "${raw}"`);
    return spoken(m[1]!, m[2]!, n);
  }

  text.split(/\r?\n/).forEach((raw, i) => {
    const n = i + 1;
    if (!raw.trim()) return;
    let m: RegExpMatchArray | null;
    if (raw.startsWith("# ")) {
      ep = parseInt(raw.slice(2));
      choice = null;
      if (!(ep >= 3 && ep <= 11)) fail(n, "화 번호는 3~11이어야 해요");
      if (ep < 10) {
        if (eps[ep - 1]) fail(n, `${ep}화가 두 번 나와요`);
        titles[ep - 3] = raw.replace(/^# \d+ ?/, "") || fail(n, `${ep}화 제목이 없어요`);
        eps[ep - 1] = [];
      }
      return;
    }
    if (!ep) fail(n, "화 제목(# 3 제목)이 먼저 나와야 해요");
    const list = ep === 10 ? ten : ep === 11 ? after : eps[ep - 1]!;
    if ((m = raw.match(/^=([012]) (\w+) \| (.+)$/))) {
      ends[Number(m[1]) as 0 | 1 | 2].push({ if: m[2], x: m[3]! });
      uses.push({ tag: m[2]!, ep: 10, line: n });
    } else if ((m = raw.match(/^~(\w+)(?: ([^|]+))? \| (.+)$/))) {
      list.push({ ...(m[2] ? spoken(m[2], m[3]!, n) : { x: m[3]! }), if: m[1] });
      uses.push({ tag: m[1]!, ep, line: n });
      choice = null;
    } else if (raw.startsWith("? ")) {
      if (ep > 9) fail(n, "선택지는 3~9화에만 넣을 수 있어요");
      choice = { x: raw.slice(2).replace(/ !$/, ""), o: [], ...(raw.endsWith(" !") ? { extra: 1 as const } : {}) };
      list.push(choice);
    } else if (raw.startsWith("* ")) {
      const c = choice ?? fail(n, "질문 없이 답변이 있어요");
      m = raw.match(/^\* (.+?)(?: \+(\d+))?(?: =(\w+)( ♥)?)?$/)!;
      option = c.o!.push(m[1]!) - 1;
      if (c.extra ? m[2] : !m[2]) fail(n, "점수는 점수 선택지에만, 빠짐없이 적어야 해요");
      if (m[2]) (c.g ??= []).push(Number(m[2]));
      if (m[3]) {
        if (tags[m[3]]) fail(n, `중복 표시 ${m[3]}`);
        tags[m[3]] = [ep - 1, c.extra ?? 0, option];
        if (m[4]) c.extra ? hearts.push(m[3]) : fail(n, "♥는 기억되는 선택에만 붙일 수 있어요");
      }
    } else if (raw.startsWith("  ")) {
      const c = choice ?? fail(n, "답변 밖의 들여쓰기");
      if (option < 0 || !c.o!.length) fail(n, "답변보다 반응이 먼저 나왔어요");
      list.push({ ...line(raw.trim(), n), on: [c.extra ?? 0, option] });
    } else {
      choice = null;
      list.push(line(raw, n));
    }
  });

  const used = new Set<string>();
  for (const { tag, ep: at, line: n } of uses) {
    const made = tags[tag] ?? fail(n, `없는 선택 표시 ${tag}`);
    if (made[0] + 1 >= at) fail(n, `${tag}는 아직 고르지 않은 선택이에요`);
    used.add(tag);
  }
  const sorted = (list: number[]) => [...list].sort((a, b) => b - a).join("·");
  for (let e = 3; e <= 9; e++) {
    const choices = (eps[e - 1] ?? fail(0, `${e}화가 없어요`)).filter((z) => z.o);
    const scored = choices.filter((z) => !z.extra);
    if (scored.length !== 1 || choices.length > 2) fail(0, `${e}화에는 점수 선택지 1개와 기억되는 선택 1개까지 넣을 수 있어요`);
    for (const z of choices) if (z.o!.length !== (z.extra ? 2 : 3)) fail(0, `${e}화 "${z.x}"의 답변은 ${z.extra ? 2 : 3}개여야 해요`);
    if (sorted(scored[0]!.g!) !== sorted(points)) fail(0, `${e}화 점수는 ${sorted(points)}이어야 해요`);
  }
  // 기억되는 선택은 모든 답이 나중에 반드시 쓰여야 한다
  for (const z of Object.keys(tags)) if (tags[z]![1] && !used.has(z)) fail(0, `기억되는 선택 ${z}가 이후에 쓰이지 않아요`);
  const extras = Object.values(eps).flat().filter((z) => z.extra).length;
  if (Object.values(tags).filter((t) => t[1]).length !== extras * 2) fail(0, "기억되는 선택의 답변에는 모두 =표시가 있어야 해요");
  if (hearts.length && hearts.length < needed) fail(0, `♥ 선택이 ${needed}개 이상이어야 재회할 수 있어요`);
  if (new Set(hearts.map((t) => tags[t]![0])).size !== hearts.length) fail(0, "한 질문에 ♥는 하나만 붙일 수 있어요");
  return { titles, eps, ten, after, ends, tags, hearts };
}
