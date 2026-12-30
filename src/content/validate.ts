import { simulate } from "../engine/simulate.ts";
import { badTokens } from "../engine/text.ts";
import type { Condition, Content, Effects, Episode } from "./schema.ts";

export interface Report {
  /** 지금 당장 고쳐야 하는 문제 (게임이 깨진다) */
  errors: string[];
  /** 출시 전에 해결해야 하는 문제. --release에서는 오류로 다룬다. */
  releaseBlockers: string[];
  progress: { written: number; final: number; expected: number };
}

/** 모바일 대사창 3줄 기준 */
export const MAX_LINE_LENGTH = 90;

/** 있어야 하는 모든 대본: 공통 루트 + 캐릭터별 루트 */
export function expectedEpisodes(content: Content): { route: string; night: number }[] {
  const { totalNights, commonNights } = content.game;
  const nights = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
  return [
    ...nights(1, commonNights).map((night) => ({ route: "common", night })),
    ...content.characters.flatMap((c) => nights(commonNights + 1, totalNights).map((night) => ({ route: c.id, night }))),
  ];
}

export const episodeId = (route: string, night: number) => `${route}-${String(night).padStart(2, "0")}`;

export function validate(content: Content): Report {
  const errors: string[] = [];
  const releaseBlockers: string[] = [];
  const { game } = content;

  const index = (label: string, items: { id: string }[]) => {
    const ids = new Set<string>();
    for (const { id } of items) {
      if (ids.has(id)) errors.push(`${label} id 중복: ${id}`);
      ids.add(id);
    }
    return ids;
  };
  const characters = index("캐릭터", content.characters);
  const flags = index("플래그", game.flags);
  const cgs = index("CG", content.cgs);
  const unlockables = index("유료 해금", content.unlockables);
  index("엔딩", content.endings);
  index("상품", content.products);
  index("에피소드", content.episodes);
  index("에셋", content.assets);
  const assetKind = new Map(content.assets.map((a) => [a.id, a.kind]));
  const unlockKind = new Map(content.unlockables.map((u) => [u.id, u.kind]));

  const need = (ok: boolean, message: string) => void (ok || errors.push(message));
  const needAsset = (id: string | undefined, kind: string, at: string) =>
    need(id === undefined || assetKind.get(id) === kind, `${at}: ${kind} 에셋 '${id}'이(가) assets.yaml에 없어요`);
  const needUnlock = (id: string | undefined, kind: string, at: string) =>
    need(id === undefined || unlockKind.get(id) === kind, `${at}: ${kind} 해금 '${id}'이(가) unlockables.yaml에 없어요`);
  const needFlags = (ids: string[], at: string) => {
    for (const f of ids) need(flags.has(f), `${at}: 플래그 '${f}'이(가) game.yaml에 없어요`);
  };
  const needCharacters = (ids: string[], at: string) => {
    for (const c of ids) need(characters.has(c), `${at}: 캐릭터 '${c}'이(가) characters.yaml에 없어요`);
  };
  const checkCondition = (c: Condition | undefined, at: string) => {
    needCharacters([...Object.keys(c?.affinityMin ?? {}), ...Object.keys(c?.affinityMax ?? {})], at);
    needFlags([...(c?.flags ?? []), ...(c?.notFlags ?? [])], at);
  };
  const checkEffects = (e: Effects | undefined, at: string) => {
    needCharacters(Object.keys(e?.affinity ?? {}), at);
    needFlags([...(e?.setFlags ?? []), ...(e?.clearFlags ?? [])], at);
  };

  // 게임 구조
  need(game.commonNights < game.totalNights, "commonNights는 totalNights보다 작아야 해요");
  need(!characters.has("common"), "'common'은 캐릭터 id로 쓸 수 없어요");
  let expectedFrom = 1;
  for (const week of game.weeks) {
    need(week.from === expectedFrom && week.to >= week.from, `${week.id}: 밤 범위가 이어지지 않아요`);
    expectedFrom = week.to + 1;
  }
  need(expectedFrom === game.totalNights + 1, `weeks가 ${game.totalNights}번째 밤까지 채워지지 않았어요`);

  // 캐릭터·엔딩
  need(
    content.characters.some((c) => !c.route.unlock && c.route.hiddenUntilHappyEndings === 0),
    "처음부터 무료로 갈 수 있는 루트가 하나는 있어야 해요",
  );
  for (const c of content.characters) {
    need("neutral" in c.faces, `${c.id}: neutral 표정이 필요해요`);
    for (const asset of Object.values(c.faces)) needAsset(asset, "sprite", c.id);
    needUnlock(c.route.unlock, "route", c.id);
    need(c.route.hiddenUntilHappyEndings < content.characters.length, `${c.id}: 숨김 조건을 만족할 수 없어요`);
    const mine = content.endings.filter((e) => e.character === c.id);
    need(mine.some((e) => e.type === "happy"), `${c.id}: 해피엔딩이 없어요`);
    need(mine.length > 0 && mine.at(-1)!.when === undefined, `${c.id}: 마지막 엔딩은 조건이 없어야 해요 (갈 곳 없는 상황 방지)`);
    need(mine.slice(0, -1).every((e) => e.when), `${c.id}: 조건 없는 엔딩 뒤의 엔딩은 절대 나오지 않아요`);
  }
  for (const e of content.endings) {
    needCharacters([e.character], e.id);
    checkCondition(e.when, e.id);
    if (e.cg) need(cgs.has(e.cg), `${e.id}: CG '${e.cg}'이(가) cgs.yaml에 없어요`);
  }
  for (const cg of content.cgs) {
    needAsset(cg.asset, "cg", cg.id);
    if (cg.character) needCharacters([cg.character], cg.id);
  }

  // 대본
  const checkText = (text: string, at: string) => {
    for (const t of badTokens(text)) errors.push(`${at}: 잘못된 치환 표시 ${t}`);
    if (text.length > MAX_LINE_LENGTH) releaseBlockers.push(`${at}: 대사가 ${text.length}자예요 (최대 ${MAX_LINE_LENGTH}자)`);
  };
  const checkEpisode = (ep: Episode) => {
    need(ep.route === "common" || characters.has(ep.route), `${ep.id}: 루트 '${ep.route}'이(가) 없어요`);
    need(
      ep.route === "common" ? ep.night <= game.commonNights : ep.night > game.commonNights && ep.night <= game.totalNights,
      `${ep.id}: ${ep.route} 루트에 ${ep.night}번째 밤은 없어요`,
    );
    need(ep.id === episodeId(ep.route, ep.night), `${ep.id}: id는 ${episodeId(ep.route, ep.night)}이어야 해요`);
    if (ep.status !== "final") releaseBlockers.push(`${ep.id}: 대본이 아직 draft예요`);

    const sceneIds = new Set(ep.scenes.map((s) => s.id));
    need(sceneIds.size === ep.scenes.length, `${ep.id}: 장면 id가 중복됐어요`);
    const links = new Map<string, string[]>();
    const choiceIds = new Set<string>();

    for (const scene of ep.scenes) {
      const here = `${ep.id}/${scene.id}`;
      const targets = [scene.next];
      links.set(scene.id, targets);
      needAsset(scene.bg, "bg", here);
      needAsset(scene.bgm, "bgm", here);
      scene.steps.forEach((step, i) => {
        const at = `${here} ${i + 1}번째 줄`;
        if ("narr" in step) checkText(step.narr, at);
        else if ("think" in step) checkText(step.think, at);
        else if ("say" in step) {
          checkText(step.say, at);
          needCharacters([step.who], at);
          const who = content.characters.find((c) => c.id === step.who);
          need(!who || !step.face || step.face in who.faces, `${at}: ${step.who}에게 '${step.face}' 표정이 없어요`);
        } else if ("cg" in step) need(cgs.has(step.cg), `${at}: CG '${step.cg}'이(가) cgs.yaml에 없어요`);
        else if ("sfx" in step) needAsset(step.sfx, "sfx", at);
        else if ("effects" in step) checkEffects(step.effects, at);
        else if ("goto" in step) {
          targets.push(step.goto);
          checkCondition(step.when, at);
        } else {
          need(!choiceIds.has(step.choice), `${at}: 선택지 id '${step.choice}' 중복`);
          choiceIds.add(step.choice);
          need(new Set(step.options.map((o) => o.id)).size === step.options.length, `${at}: 옵션 id가 중복됐어요`);
          need(step.options.some((o) => !o.when && !o.unlock), `${at}: 조건 없는 무료 옵션이 하나는 있어야 해요 (진행 막힘 방지)`);
          for (const o of step.options) {
            checkText(o.text, at);
            checkCondition(o.when, at);
            checkEffects(o.effects, at);
            needUnlock(o.unlock, "choice", at);
            if (o.goto) targets.push(o.goto);
          }
        }
      });
      for (const t of targets) need(t === "END" || sceneIds.has(t), `${here}: 없는 장면 '${t}'(으)로 이동해요`);
    }

    const reached = new Set<string>();
    const queue = [ep.scenes[0]!.id];
    while (queue.length) {
      const id = queue.pop()!;
      if (reached.has(id)) continue;
      reached.add(id);
      queue.push(...(links.get(id) ?? []));
    }
    need(reached.has("END"), `${ep.id}: 에피소드가 끝나지 않아요 (END에 닿지 않음)`);
    for (const id of sceneIds) need(reached.has(id), `${ep.id}/${id}: 아무 데서도 오지 않는 장면이에요`);
  };
  content.episodes.forEach(checkEpisode);

  // 출시 준비도
  const expected = expectedEpisodes(content);
  const written = new Set(content.episodes.map((e) => e.id));
  const missing = expected.filter((e) => !written.has(episodeId(e.route, e.night)));
  for (const route of new Set(missing.map((m) => m.route))) {
    const nights = missing.filter((m) => m.route === route).map((m) => m.night);
    releaseBlockers.push(`${route} 루트: 대본 ${nights.length}개가 없어요 (${nights[0]}~${nights.at(-1)}번째 밤 사이)`);
  }
  const placeholders = content.assets.filter((a) => a.status !== "final").length;
  if (placeholders) releaseBlockers.push(`에셋 ${placeholders}/${content.assets.length}개가 아직 임시(placeholder)예요`);
  for (const a of content.assets) {
    if (a.status === "final" && !a.license) releaseBlockers.push(`에셋 ${a.id}: 출처·라이선스가 비어 있어요`);
  }
  for (const u of unlockables) {
    const used =
      content.characters.some((c) => c.route.unlock === u) ||
      content.episodes.some((e) => e.scenes.some((s) => s.steps.some((st) => "choice" in st && st.options.some((o) => o.unlock === u))));
    if (!used) releaseBlockers.push(`유료 해금 ${u}: 게임 어디에서도 쓰이지 않아요 (팔면 안 돼요)`);
  }

  // 참조가 모두 맞을 때만 실제로 플레이해 볼 수 있다
  if (errors.length === 0) {
    try {
      const sim = simulate(content);
      if (missing.length === 0) {
        for (const e of content.endings) {
          if (!sim.endings.has(e.id)) releaseBlockers.push(`엔딩 ${e.id}: 자동 플레이 ${sim.runs}회에서 한 번도 나오지 않았어요`);
        }
      }
    } catch (e) {
      errors.push(`자동 플레이 실패: ${(e as Error).message}`);
    }
  }

  return {
    errors,
    releaseBlockers,
    progress: {
      written: content.episodes.length,
      final: content.episodes.filter((e) => e.status === "final").length,
      expected: expected.length,
    },
  };
}
