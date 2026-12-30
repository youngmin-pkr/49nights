import type { Content } from "../content/schema.ts";
import { createEngine } from "./engine.ts";
import type { Account, SaveState } from "./engine.ts";

export interface SimulationResult {
  runs: number;
  endings: Map<string, number>;
  /** 대본이 아직 없어 멈춘 밤 → 횟수 */
  missing: Map<string, number>;
}

/** 항상 같은 결과가 나오는 난수 (mulberry32) */
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t >>> 0) % 1_000_000) / 1_000_000;
  };
}

/**
 * 처음부터 끝까지 자동으로 여러 번 플레이해 어떤 엔딩이 나오는지 센다.
 * 캐릭터마다 호감도를 최대한 올리는/낮추는/무작위로 고르는 성향을 섞는다.
 * 표본 검사이므로 "안 나온 엔딩"은 불가능하다는 증명이 아니라 살펴보라는 신호다.
 */
export function simulate(content: Content, runsPerRoute = 60): SimulationResult {
  const engine = createEngine(content);
  const written = new Set(content.episodes.map((e) => `${e.route}/${e.night}`));
  const account: Account = {
    unlocks: content.unlockables.map((u) => u.id),
    clearedEndings: content.endings.map((e) => e.id),
  };
  const result: SimulationResult = { runs: 0, endings: new Map(), missing: new Map() };
  const count = (map: Map<string, number>, key: string) => map.set(key, (map.get(key) ?? 0) + 1);
  if (!written.has("common/1")) {
    count(result.missing, "common/1");
    return result;
  }

  for (const [ci, target] of content.characters.entries()) {
    for (let run = 0; run < runsPerRoute; run++) {
      const random = rng(ci * 10_007 + run);
      // 0 = 호감도 최대, 1 = 최소, 그 사이 = 섞어서
      const coldness = run / Math.max(1, runsPerRoute - 1);
      let state = engine.newGame();
      result.runs++;
      play: for (let i = 0; ; i++) {
        if (i > 200_000) throw new Error("시뮬레이션이 끝나지 않아요 (대본에 무한 반복이 있어요)");
        const view = engine.view(state, account);
        switch (view.type) {
          case "ending":
            count(result.endings, view.ending.id);
            break play;
          case "choice": {
            const scored = view.options
              .map((o) => {
                const next = engine.choose(state, o.id, account);
                return { next, score: gain(state, next, target.id), tie: random() };
              })
              .sort((a, b) => b.score - a.score || a.tie - b.tie);
            // 공통 루트에서는 목표 캐릭터를 우선해 루트에 들어가고, 이후에는 성향대로 고른다.
            const cold = state.route !== "common" && random() < coldness;
            state = (cold ? scored.at(-1)! : scored[0]!).next;
            break;
          }
          case "routeSelect": {
            const wanted = view.routes.find((r) => r.characterId === target.id) ?? view.routes[0]!;
            const key = `${wanted.characterId}/${state.night + 1}`;
            if (!written.has(key)) {
              count(result.missing, key);
              break play;
            }
            state = engine.selectRoute(state, wanted.characterId, account);
            break;
          }
          case "nightEnd": {
            const last = state.night === content.game.totalNights;
            const fork = state.route === "common" && state.night === content.game.commonNights;
            const key = `${state.route}/${state.night + 1}`;
            if (!last && !fork && !written.has(key)) {
              count(result.missing, key);
              break play;
            }
            state = engine.advance(state);
            break;
          }
          default:
            state = engine.advance(state);
        }
      }
    }
  }
  return result;
}

const gain = (before: SaveState, after: SaveState, id: string) => (after.affinity[id] ?? 0) - (before.affinity[id] ?? 0);
