/**
 * 대본 속 주인공 이름 치환. 플레이어가 지은 이름의 받침에 맞춰 조사를 고른다.
 *   {name}      → 서우 / 하늘
 *   {name|은는} → 서우는 / 하늘은
 */
const PARTICLES: Record<string, [string, string]> = {
  은는: ["은", "는"],
  이가: ["이", "가"],
  을를: ["을", "를"],
  과와: ["과", "와"],
  아야: ["아", "야"],
  이라고: ["이라고", "라고"],
  이에요: ["이에요", "예요"],
  으로: ["으로", "로"],
};

const TOKEN = /\{([^}]*)\}/g;

function batchim(name: string): number {
  const code = name.charCodeAt(name.length - 1) - 0xac00;
  return code >= 0 && code <= 11171 ? code % 28 : 0; // 한글이 아니면 받침 없음으로 본다
}

export function formatText(text: string, playerName: string): string {
  return text.replace(TOKEN, (token, body: string) => {
    const [key, particle] = body.split("|");
    if (key !== "name") return token;
    if (!particle) return playerName;
    const pair = PARTICLES[particle];
    if (!pair) return token;
    const b = batchim(playerName);
    const useFirst = particle === "으로" ? b !== 0 && b !== 8 : b !== 0; // ㄹ 받침은 '로'
    return playerName + pair[useFirst ? 0 : 1];
  });
}

/** 대본에 잘못 쓴 치환 표시를 찾는다. */
export function badTokens(text: string): string[] {
  return [...text.matchAll(TOKEN)]
    .filter(([, body = ""]) => {
      const [key, particle, ...rest] = body.split("|");
      return key !== "name" || rest.length > 0 || (particle !== undefined && !(particle in PARTICLES));
    })
    .map(([token]) => token);
}
