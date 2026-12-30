import type { Content, Episode } from "../src/content/schema.ts";

/** 4일짜리 작은 게임. 공통 2밤 → 루트(a 무료, b 유료, c 숨김) 2밤 → 엔딩. */
export function miniContent(): Content {
  const night = (route: string, n: number, who: string): Episode => ({
    id: `${route}-0${n}`,
    route,
    night: n,
    title: "t",
    status: "final",
    scenes: [
      {
        id: "s1",
        bg: "bg",
        steps: [
          { narr: "시작" },
          {
            choice: "c1",
            options: [
              { id: "warm", text: "좋아", effects: { affinity: { [who]: 20 } } },
              { id: "cold", text: "싫어", effects: { setFlags: ["rude"] }, goto: "s2" },
              // 숨김 캐릭터 c의 호감도는 2번째 밤에서만 얻는다
              ...(n === 2 ? [{ id: "other", text: "글쎄", effects: { affinity: { c: 20 } } }] : []),
            ],
          },
        ],
        next: "END",
      },
      { id: "s2", bg: "bg", steps: [{ goto: "END", when: { flags: ["nice"] } }, { cg: "cg1" }], next: "END" },
    ],
  });
  const chars = ["a", "b", "c"];
  return {
    game: {
      title: "mini",
      totalNights: 4,
      commonNights: 2,
      affinity: { min: 0, max: 50, start: 0 },
      weeks: [{ id: "w1", title: "w", from: 1, to: 4, theme: "t" }],
      flags: [{ id: "rude", note: "n" }, { id: "nice", note: "n" }],
    },
    characters: chars.map((id) => ({
      id,
      name: id,
      age: 25,
      role: "r",
      keywords: ["k"],
      summary: "s",
      secret: "s",
      voice: { tone: "t", sample: "s" },
      color: "#000000",
      faces: { neutral: "spr" },
      route: { minAffinity: 20, hiddenUntilHappyEndings: id === "c" ? 1 : 0, ...(id === "b" ? { unlock: "route_b" } : {}) },
    })),
    endings: chars.flatMap((c) => [
      { id: `${c}_happy`, character: c, type: "happy" as const, title: "h", when: { affinityMin: { [c]: 40 } }, summary: "s", cg: "cg2" },
      { id: `${c}_bad`, character: c, type: "bad" as const, title: "b", summary: "s" },
    ]),
    cgs: [{ id: "cg1", title: "1", asset: "img" }, { id: "cg2", title: "2", asset: "img" }],
    assets: [
      { id: "bg", kind: "bg", file: "f", status: "final", license: "직접 제작" },
      { id: "spr", kind: "sprite", file: "f", status: "final", license: "직접 제작" },
      { id: "img", kind: "cg", file: "f", status: "final", license: "직접 제작" },
    ],
    unlockables: [{ id: "route_b", kind: "route", name: "b", priceGems: 10 }],
    products: [{ id: "gems", name: "g", paidGems: 10, bonusGems: 1, priceKrw: 1000 }],
    episodes: [night("common", 1, "a"), night("common", 2, "b"), ...chars.flatMap((c) => [night(c, 3, c), night(c, 4, c)])],
  };
}
