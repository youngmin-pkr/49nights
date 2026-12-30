import type { ChoiceOption, Condition, Content, Effects, Ending, Episode, Step } from "../content/schema.ts";

/**
 * 스토리 진행 엔진. 화면·서버·DB를 전혀 모르는 순수 함수라서
 * 웹이든 앱이든 같은 코드로 진행 상태를 계산한다. 입력받은 state는 바꾸지 않는다.
 */

export const SAVE_VERSION = 1;

interface Progress {
  affinity: Record<string, number>;
  flags: string[];
  cgs: string[];
}

export interface SaveState extends Progress {
  saveVersion: number;
  night: number;
  /** common 또는 선택한 캐릭터 id */
  route: string;
  position:
    | { at: "story"; episodeId: string; episodeRev: string; sceneId: string; step: number }
    | { at: "nightEnd" }
    | { at: "routeSelect" }
    | { at: "ending"; endingId: string };
  /** 이번 밤을 시작할 때의 상태. 대본이 업데이트되면 여기서 다시 시작한다. */
  checkpoint: Progress;
  choices: { episodeId: string; choiceId: string; optionId: string }[];
}

/** 세이브 슬롯이 아니라 계정에 속한 정보 */
export interface Account {
  unlocks: readonly string[];
  clearedEndings: readonly string[];
}

export interface OptionView {
  id: string;
  text: string;
  /** 아직 구매하지 않은 유료 선택지면 unlockable id */
  locked?: string;
}

export type View =
  | { type: "line"; bg: string; bgm?: string; step: Extract<Step, { narr: string } | { think: string } | { say: string } | { cg: string } | { sfx: string }> }
  | { type: "choice"; bg: string; bgm?: string; choiceId: string; options: OptionView[] }
  | { type: "nightEnd"; night: number }
  | { type: "routeSelect"; routes: { characterId: string; locked?: string }[] }
  | { type: "ending"; ending: Ending };

export interface Engine {
  newGame(): SaveState;
  resume(state: SaveState): SaveState;
  view(state: SaveState, account: Account): View;
  /** 대사 넘기기, 또는 밤이 끝난 뒤 다음 밤으로 */
  advance(state: SaveState): SaveState;
  choose(state: SaveState, optionId: string, account: Account): SaveState;
  selectRoute(state: SaveState, characterId: string, account: Account): SaveState;
}

export function matches(when: Condition | undefined, p: Progress): boolean {
  if (!when) return true;
  return (
    Object.entries(when.affinityMin ?? {}).every(([c, v]) => (p.affinity[c] ?? 0) >= v) &&
    Object.entries(when.affinityMax ?? {}).every(([c, v]) => (p.affinity[c] ?? 0) <= v) &&
    (when.flags ?? []).every((f) => p.flags.includes(f)) &&
    !(when.notFlags ?? []).some((f) => p.flags.includes(f))
  );
}

/** 대본 내용이 바뀌었는지 알아보는 지문. 브라우저에서도 동기로 돌도록 FNV-1a를 쓴다. */
function revision(episode: Episode): string {
  let h = 0x811c9dc5;
  for (const ch of JSON.stringify(episode.scenes)) h = Math.imul(h ^ ch.codePointAt(0)!, 0x01000193);
  return (h >>> 0).toString(16);
}

const snapshot = (p: Progress): Progress => ({ affinity: { ...p.affinity }, flags: [...p.flags], cgs: [...p.cgs] });

export function createEngine(content: Content): Engine {
  const { game } = content;
  const episodes = new Map(content.episodes.map((e) => [`${e.route}/${e.night}`, { ...e, rev: revision(e) }]));

  function episodeFor(state: Pick<SaveState, "route" | "night">) {
    const episode = episodes.get(`${state.route}/${state.night}`);
    if (!episode) throw new Error(`대본이 없어요: ${state.route} 루트 ${state.night}번째 밤`);
    return episode;
  }

  function sceneOf(state: SaveState) {
    if (state.position.at !== "story") throw new Error(`지금은 대본 진행 중이 아니에요 (${state.position.at})`);
    const { sceneId } = state.position;
    const scene = episodeFor(state).scenes.find((s) => s.id === sceneId);
    if (!scene) throw new Error(`장면이 없어요: ${sceneId}`);
    return { scene, pos: state.position };
  }

  function apply(state: SaveState, effects: Effects | undefined): SaveState {
    if (!effects) return state;
    const affinity = { ...state.affinity };
    for (const [c, delta] of Object.entries(effects.affinity ?? {})) {
      affinity[c] = Math.min(game.affinity.max, Math.max(game.affinity.min, (affinity[c] ?? game.affinity.start) + delta));
    }
    const flags = new Set([...state.flags, ...(effects.setFlags ?? [])]);
    for (const f of effects.clearFlags ?? []) flags.delete(f);
    return { ...state, affinity, flags: [...flags] };
  }

  function startNight(state: SaveState): SaveState {
    const episode = episodeFor(state);
    return settle({
      ...state,
      checkpoint: snapshot(state),
      position: { at: "story", episodeId: episode.id, episodeRev: episode.rev, sceneId: episode.scenes[0]!.id, step: 0 },
    });
  }

  function enterScene(state: SaveState, target: string): SaveState {
    if (target === "END") return { ...state, position: { at: "nightEnd" } };
    const { pos } = sceneOf(state);
    return { ...state, position: { ...pos, sceneId: target, step: 0 } };
  }

  /** 화면에 보일 것이 나올 때까지 효과·이동 스텝을 처리한다. */
  function settle(state: SaveState): SaveState {
    for (let i = 0; i < 10_000; i++) {
      if (state.position.at !== "story") return state;
      const { scene, pos } = sceneOf(state);
      const step = scene.steps[pos.step];
      if (!step) state = enterScene(state, scene.next);
      else if ("goto" in step && matches(step.when, state)) state = enterScene(state, step.goto);
      else if ("goto" in step || "effects" in step) {
        if ("effects" in step) state = apply(state, step.effects);
        state = { ...state, position: { ...pos, step: pos.step + 1 } };
      } else if ("cg" in step && !state.cgs.includes(step.cg)) return { ...state, cgs: [...state.cgs, step.cg] };
      else return state;
    }
    throw new Error("장면 이동이 끝나지 않아요 (무한 반복)");
  }

  const lockFor = (unlock: string | undefined, account: Account) =>
    unlock && !account.unlocks.includes(unlock) ? { locked: unlock } : {};

  const optionsOf = (options: ChoiceOption[], state: SaveState) => options.filter((o) => matches(o.when, state));

  /** 호감도 기준을 넘은 캐릭터 + 무료로 갈 수 있는 최고 호감도 캐릭터. 갈 곳이 없는 상황을 막는다. */
  function routesOf(state: SaveState, account: Account) {
    const happy = new Set(
      content.endings.filter((e) => e.type === "happy" && account.clearedEndings.includes(e.id)).map((e) => e.character),
    );
    const visible = content.characters.filter((c) => happy.size >= c.route.hiddenUntilHappyEndings);
    const score = (id: string) => state.affinity[id] ?? 0;
    const usable = visible.filter((c) => !c.route.unlock || account.unlocks.includes(c.route.unlock));
    const top = usable.toSorted((a, b) => score(b.id) - score(a.id))[0];
    return visible
      .filter((c) => c === top || score(c.id) >= c.route.minAffinity)
      .map((c) => ({ characterId: c.id, ...lockFor(c.route.unlock, account) }));
  }

  return {
    newGame() {
      const start: Progress = {
        affinity: Object.fromEntries(content.characters.map((c) => [c.id, game.affinity.start])),
        flags: [],
        cgs: [],
      };
      return startNight({
        ...start,
        saveVersion: SAVE_VERSION,
        night: 1,
        route: "common",
        position: { at: "nightEnd" },
        checkpoint: snapshot(start),
        choices: [],
      });
    },

    resume(state) {
      if (state.saveVersion !== SAVE_VERSION) throw new Error(`지원하지 않는 세이브 버전이에요: ${state.saveVersion}`);
      const { position } = state;
      if (position.at !== "story" || position.episodeRev === episodeFor(state).rev) return state;
      return startNight({
        ...state,
        ...snapshot(state.checkpoint),
        choices: state.choices.filter((c) => c.episodeId !== position.episodeId),
      });
    },

    view(state, account) {
      const { position } = state;
      if (position.at === "nightEnd") return { type: "nightEnd", night: state.night };
      if (position.at === "routeSelect") return { type: "routeSelect", routes: routesOf(state, account) };
      if (position.at === "ending") {
        const ending = content.endings.find((e) => e.id === position.endingId);
        if (!ending) throw new Error(`엔딩이 없어요: ${position.endingId}`);
        return { type: "ending", ending };
      }
      const { scene, pos } = sceneOf(state);
      const step = scene.steps[pos.step]!;
      const stage = { bg: scene.bg, ...(scene.bgm ? { bgm: scene.bgm } : {}) };
      if ("choice" in step) {
        const options = optionsOf(step.options, state).map((o) => ({ id: o.id, text: o.text, ...lockFor(o.unlock, account) }));
        return { type: "choice", ...stage, choiceId: step.choice, options };
      }
      if ("goto" in step || "effects" in step) throw new Error("처리되지 않은 스텝이에요");
      return { type: "line", ...stage, step };
    },

    advance(state) {
      if (state.position.at === "nightEnd") {
        if (state.night === game.totalNights) {
          const ending = content.endings.find((e) => e.character === state.route && matches(e.when, state));
          if (!ending) throw new Error(`${state.route} 루트에 맞는 엔딩이 없어요`);
          const cgs = ending.cg && !state.cgs.includes(ending.cg) ? [...state.cgs, ending.cg] : state.cgs;
          return { ...state, cgs, position: { at: "ending", endingId: ending.id } };
        }
        if (state.night === game.commonNights && state.route === "common") return { ...state, position: { at: "routeSelect" } };
        return startNight({ ...state, night: state.night + 1 });
      }
      const { scene, pos } = sceneOf(state);
      if ("choice" in scene.steps[pos.step]!) throw new Error("선택지를 먼저 골라야 해요");
      return settle({ ...state, position: { ...pos, step: pos.step + 1 } });
    },

    choose(state, optionId, account) {
      const { scene, pos } = sceneOf(state);
      const step = scene.steps[pos.step]!;
      if (!("choice" in step)) throw new Error("지금은 선택지가 아니에요");
      const option = optionsOf(step.options, state).find((o) => o.id === optionId);
      if (!option) throw new Error(`고를 수 없는 선택지예요: ${optionId}`);
      if (lockFor(option.unlock, account).locked) throw new Error(`구매가 필요한 선택지예요: ${option.unlock}`);
      const chosen: SaveState = {
        ...apply(state, option.effects),
        choices: [...state.choices, { episodeId: pos.episodeId, choiceId: step.choice, optionId }],
      };
      return settle(option.goto ? enterScene(chosen, option.goto) : { ...chosen, position: { ...pos, step: pos.step + 1 } });
    },

    selectRoute(state, characterId, account) {
      if (state.position.at !== "routeSelect") throw new Error("지금은 루트를 고를 수 없어요");
      const route = routesOf(state, account).find((r) => r.characterId === characterId);
      if (!route) throw new Error(`고를 수 없는 루트예요: ${characterId}`);
      if (route.locked) throw new Error(`구매가 필요한 루트예요: ${route.locked}`);
      return startNight({ ...state, route: characterId, night: state.night + 1 });
    },
  };
}
