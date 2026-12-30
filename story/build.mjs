// 사용법: node story/build.mjs <원본 Nights61.html> <만들 파일.html>
// story/*.txt 대본을 읽어 검사한 뒤 게임 파일의 03~11화에 넣는다.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const NAMES = ["무진", "이안", "서율", "하람"];
const FILES = ["mujin", "ian", "seoyul", "haram"];
const FACES = { 미소: 1, 수줍음: 2, 분노: 3, 눈물: 4, 웃음: 5, 달빛: 6 };
const SCENES = { 강변: 29 };
const OTHERS = ["나", "별이", "주인", "단속관", "할머니"];

export function parse(text, r) {
  const eps = {}, ten = [], after = [], ends = [[], [], []], tags = {}, uses = [];
  let ep = 0, choice = null, option = -1;
  const fail = (n, m) => { throw new Error(`${FILES[r]}.txt ${n}줄: ${m}`); };

  function spoken(head, body, n) {
    if (head.startsWith("-")) {
      const scene = head.slice(1).replace(/[[\]]/g, "");
      if (scene && !(scene in SCENES)) fail(n, `모르는 장면 ${scene}`);
      return scene ? { x: body, p: SCENES[scene] } : { x: body };
    }
    const [who, face, ...rest] = head.split(" ");
    if (rest.length || (who !== NAMES[r] && !OTHERS.includes(who))) fail(n, `모르는 화자 ${head}`);
    if (face && (who !== NAMES[r] || !(face in FACES))) fail(n, `모르는 표정 ${face}`);
    return who === NAMES[r] ? { x: body, w: who, f: FACES[face] ?? 0 } : { x: body, w: who };
  }
  function line(raw, n) {
    const narration = raw.match(/^(-(?:\[[^\]]+\])?) (.+)$/);
    if (narration) return spoken(narration[1], narration[2], n);
    const m = raw.match(/^([^:]+): (.+)$/);
    if (!m) fail(n, `읽을 수 없는 줄 "${raw}"`);
    return spoken(m[1], m[2], n);
  }

  text.split("\n").forEach((raw, i) => {
    const n = i + 1;
    if (!raw.trim()) return;
    if (raw.startsWith("# ")) { ep = parseInt(raw.slice(2)); choice = null; if (ep < 10) eps[ep - 1] = []; return; }
    const list = ep === 10 ? ten : ep === 11 ? after : eps[ep - 1];
    let m;
    if ((m = raw.match(/^=(\d) (\w+) \| (.+)$/))) { ends[m[1]].push({ if: m[2], x: m[3] }); uses.push([m[2], 10, n]); return; }
    if ((m = raw.match(/^~(\w+)(?: ([^|]+))? \| (.+)$/))) {
      list.push({ ...(m[2] ? spoken(m[2], m[3], n) : { x: m[3] }), if: m[1] });
      uses.push([m[1], ep, n]); choice = null; return;
    }
    if (raw.startsWith("? ")) { choice = { x: raw.slice(2).replace(/ !$/, ""), o: [], ...(raw.endsWith(" !") ? { extra: 1 } : {}) }; list.push(choice); return; }
    if (raw.startsWith("* ")) {
      if (!choice) fail(n, "질문 없이 답변이 있어요");
      m = raw.match(/^\* (.+?)(?: \+(\d+))?(?: =(\w+))?$/);
      option = choice.o.push(m[1]) - 1;
      if (choice.extra ? m[2] : !m[2]) fail(n, "점수는 점수 선택지에만, 빠짐없이 적어야 해요");
      if (m[2]) (choice.g ??= []).push(+m[2]);
      if (m[3]) { if (tags[m[3]]) fail(n, `중복 표시 ${m[3]}`); tags[m[3]] = [ep - 1, choice.extra ? 1 : 0, option]; }
      return;
    }
    if (raw.startsWith("  ")) { if (!choice) fail(n, "답변 밖의 들여쓰기"); list.push({ ...line(raw.trim(), n), on: [choice.extra ? 1 : 0, option] }); return; }
    choice = null; list.push(line(raw, n));
  });

  for (const [tag, at, n] of uses) {
    if (!tags[tag]) fail(n, `없는 선택 표시 ${tag}`);
    if (tags[tag][0] + 1 >= at) fail(n, `${tag}는 아직 고르지 않은 선택이에요`);
  }
  const used = new Set(uses.map((u) => u[0]));
  for (let e = 2; e < 9; e++) {
    const c = eps[e].filter((z) => z.o), scored = c.filter((z) => !z.extra);
    if (scored.length !== 1 || c.length - scored.length > 1) fail(0, `${e + 1}화 선택지 개수`);
    if ([...scored[0].g].sort((a, b) => b - a).join() !== "13,8,3") fail(0, `${e + 1}화 점수는 13·8·3이어야 해요`);
    for (const z of c) if (z.extra ? z.o.length !== 2 : z.o.length !== 3) fail(0, `${e + 1}화 답변 개수`);
  }
  // 기억되는 선택은 모든 답이 나중에 반드시 쓰여야 한다
  for (const [tag, [, extra]] of Object.entries(tags)) if (extra && !used.has(tag)) fail(0, `${tag}가 이후에 쓰이지 않아요`);
  return { eps, ten, after, ends, tags, used: [...used] };
}

export const story = FILES.map((f, r) => parse(readFileSync(join(import.meta.dirname, `${f}.txt`), "utf8"), r));

const RUNTIME = `
const story=${"%STORY%"},ages=[30,28,27,23],VER=62
function chose(s,tag){let [e,x,o]=story[s.r].tags[tag];return ((x?s.c?.[e]:s.a[e])||0)===o}
function shown(s,l){return l.filter(z=>(!z.if||chose(s,z.if))&&(!z.on||((z.on[0]?s.c?.[s.e]:s.a[s.e])||0)===z.on[1]))}
function scenes(s){let k=s.r*7,p=k;return shown(s,story[s.r].eps[s.e]).map(z=>{p=z.p??(z.f!==undefined?k+z.f:p);return {p,x:z.x,w:z.w==='나'?db.name:z.w||'',o:z.o||null,g:z.g,extra:z.extra}})}
function recall(s,l,p){return shown(s,l).map(z=>({p:z.f!==undefined?s.r*7+z.f:p,x:z.x,w:z.w||'',o:null}))}
function upgrade(a){if(!a||a.v===VER)return;a.v=VER;a.c=[];if(!Array.isArray(a.a))return
if(a.e>1&&a.e<9){if(Number.isInteger(a.a[a.e]))a.e++;a.l=0}
if(a.e===9)a.l=a.end>=0?script(a).length:0
if(a.e===10)a.l=0}
`;

export function build(html) {
  const swap = (from, to) => {
    const parts = html.split(from);
    if (parts.length !== 2) throw new Error(`원본에서 바꿀 곳을 ${parts.length - 1}번 찾았어요: ${from.slice(0, 60)}`);
    html = parts.join(to);
  };
  const data = JSON.stringify(story.map(({ eps, ten, after, ends, tags }) => ({ eps, ten, after, ends, tags }))).replaceAll("<", "\\u003c");
  swap("function script(s){\n", RUNTIME.replace("%STORY%", () => data) + "function script(s){\n");
  swap("if(e>=13)return free(s)\n", "if(e>=13)return free(s)\nif(e<9)return scenes(s)\n");
  swap("'제49조 부칙'),he(4,", "'제49조 부칙'),...recall(s,story[r].ten,k+1),he(4,");
  swap(",t(end===0?[31,7,15,21][r]:30,ending[r][end]||'','결말')", ",...(end<0?[]:recall(s,story[r].ends[end],end===0?k+6:30)),t(end===0?[31,7,15,21][r]:30,ending[r][end]||'','결말')");
  swap("t(scene,intro,name),he(face,x)", "t(scene,intro,name),...(e===10?recall(s,story[r].after,scene):[]),he(face,x)");
  // 저장 상태
  swap("a:[],end:-1,extra:0};save()", "a:[],c:[],v:VER,end:-1,extra:0};save()");
  swap("function retry(){s.l=4;s.end=-1;", "function retry(){s.end=-1;s.l=script(s).findIndex(z=>z.o);");
  swap("let a=d.run;if(a&&", "let a=d.run;upgrade(a);if(a&&");
  swap("!good(a.l,20)", "!good(a.l,200)||!Array.isArray(a.c)||!a.c.every(i=>i===null||good(i,2))");
  swap("setupPhone()\nrender();showTitle()", "setupPhone()\nupgrade(s)\nrender();showTitle()");
  // 선택
  swap("s.a[e]=j\nif(e<2)", "if(z.extra){(s.c||=[])[e]=j;msg('✦ 이 선택은 이야기에 남아요');s.l++;save();render();return}\ns.a[e]=j\nif(e<2)");
  html = html.replace(/let gain=\[13,8,3\]\[.*?\]\|\|4;gain=/, () => "let gain=z.g?z.g[j]:4;gain=");
  if (!html.includes("let gain=z.g?")) throw new Error("점수 계산을 바꾸지 못했어요");
  swap(":auto?'선택 후 자동 진행':'CHOICE')", ":z.extra?'기억되는 선택':auto?'선택 후 자동 진행':'CHOICE')");
  // 음성이 있는 대사에만 음성 버튼
  swap("((N.includes(z.w)||s.e===0&&z.w==='낯선 남자')?", "(dubBank[z.w==='낯선 남자'?0:N.indexOf(z.w)]?.[z.x]?");
  swap("'　 /　 '+job[i]+'</small><h2>'+N[i]+'</h2><p>'+desc[i]", "'　 /　 '+job[i]+'</small><h2>'+N[i]+'</h2><p class=dim>외형 나이 '+ages[i]+'세</p><p>'+desc[i]");
  return html;
}

if (process.argv[1] === import.meta.filename) {
  const [, , from, to] = process.argv;
  if (!from || !to) { console.error("사용법: node story/build.mjs <원본.html> <결과.html>"); process.exit(1); }
  writeFileSync(to, build(readFileSync(from, "utf8")));
  console.log(`만들었어요: ${to}`);
}
