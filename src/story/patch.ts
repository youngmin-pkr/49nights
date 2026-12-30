import type { Content } from "../content/load.ts";
import { FACE_NAMES } from "./parse.ts";
import { PHONE_CSS, PHONE_JS } from "./phone.ts";

const RUNTIME = `
const story=%STORY%,common=%COMMON%,lastNight=%LAST%,ages=%AGES%,VER=64,NEED=%NEED%
function secret(r){return !!story[r]?.hearts.length}
function bond(r,h){return secret(r)?(h<20?'아직 낯선 사이':h<45?'자꾸 눈이 마주치는 사이':h<75?'손끝이 스치는 사이':'놓치고 싶지 않은 사이'):'♥ '+h}
function lacks(s){let S=story[s.r];return S.hearts.filter(t=>!chose(s,t))}
function ready(s){let S=story[s.r];return s.h[s.r]>=%REUNION%&&(!S.hearts.length||S.hearts.length-lacks(s).length>=NEED)}
function rewind(e){let S=story[s.r],lost=0;for(let i=e;i<9;i++){let c=S.eps[i].find(z=>z.g);lost+=c.g[s.a[i]]||0}
s.h[s.r]=Math.max(0,s.h[s.r]-lost);s.a.length=e;(s.c||=[]).length=Math.min(s.c.length,e);s.e=e;s.l=0;s.end=-1;save();render()}
function afterword(s){if(!secret(s.r)||s.a[9]!==0)return null;let l=lacks(s),S=story[s.r]
let e=S.hearts.length-l.length<NEED?S.tags[l[0]][0]:2
return ['고백은 닿았지만, '+N[s.r]+'에게는 아직 확인하지 못한 마음이 있었어요. '+(e>2?(e+1)+'화에서 그가 흔들리던 순간을 다시 떠올려 보세요.':'조금 더 마음을 표현해 보세요.'),b((e+1)+'화부터 다시 하기','rewind('+e+')','gold')]}
function chose(s,tag){let [e,x,o]=story[s.r].tags[tag];return ((x?s.c?.[e]:s.a[e])||0)===o}
function shown(s,l){return l.filter(z=>(!z.if||chose(s,z.if))&&(!z.on||((z.on[0]?s.c?.[s.e]:s.a[s.e])||0)===z.on[1]))}
function scenes(s){let k=s.r*7,p=k;return shown(s,story[s.r].eps[s.e]).map(z=>{p=z.p??(z.f!==undefined?k+z.f:p);return {p,x:z.x,w:z.w==='나'?db.name:z.w||'',o:z.o||null,g:z.g,extra:z.extra}})}
function recall(s,l,p){return shown(s,l).map(z=>({p:z.f!==undefined?s.r*7+z.f:p,x:z.x,w:z.w||'',o:null}))}
function shared(s,l){return l.flatMap(z=>{let c=z.answers?.[s.a[s.e]||0],q={p:z.picture,x:z.text,w:z.who==='나'?db.name:z.who||'',o:z.answers?.map(y=>y.text)||null};return c?[q,{p:c.picture,x:c.reply,w:c.who,o:null}]:[q]})}
function upgrade(a){if(!a||a.v===VER)return;if(a.v===63&&a.r===1){a.v=VER;return}a.v=VER;a.c=[];if(!Array.isArray(a.a))return
if(a.e>1&&a.e<9){if(Number.isInteger(a.a[a.e]))a.e++;a.l=0}
if(a.e===9)a.l=a.end>=0?script(a).length:0
if(a.e===10)a.l=0}
function ask(text,yes){return new Promise(done=>{let d=document.createElement('dialog');d.className='ask';d.innerHTML='<p>'+text+'</p><button class=action value=y>'+yes+'</button><button class=action>취소</button>';d.onclick=e=>{let t=e.target.closest('button');if(t)d.close(t.value)};d.onclose=()=>{d.remove();done(d.returnValue==='y')};document.body.append(d);d.showModal()})}
let saver=null;window.claude?.use?.('downloads').then(x=>saver=x,()=>{})
`;
const DIALOG_CSS = ".ask{width:min(320px,86vw);padding:22px;border:1px solid var(--line);border-radius:18px;background:#1b1828;color:var(--pale);text-align:center}.ask::backdrop{background:#070512c4}.ask button{display:block;width:100%;margin-top:10px;min-height:46px;justify-content:center;text-align:center}.ask button[value=y]{border-color:var(--gold);color:var(--gold)}";

/**
 * 원본 게임(6.1)의 글을 content/와 story/의 글로 바꾼 HTML을 만든다. 원본이 달라 바꿀 곳을 못 찾으면 멈춘다.
 * portraits는 인물별 새 그림 7장이고, null이면 원래 그림을 쓴다.
 */
export function patchGame(html: string, content: Content, portraits: (string[] | null)[] = []): string {
  const once = (text: string) => {
    const count = html.split(text).length - 1;
    if (count !== 1) throw new Error(`원본에서 바꿀 곳을 ${count}번 찾았어요: ${text.slice(0, 60)}`);
    return html.indexOf(text);
  };
  const swap = (from: string, to: string) => {
    const at = once(from);
    html = html.slice(0, at) + to + html.slice(at + from.length);
  };
  /** from부터 to 바로 앞까지를 바꾼다. */
  const swapUntil = (from: string, to: string, text: string) => {
    const at = once(from);
    const end = html.indexOf(to, at + from.length);
    if (end < 0) throw new Error(`원본에서 끝을 찾지 못했어요: ${from}`);
    html = html.slice(0, at) + text + html.slice(end);
  };
  const js = (value: unknown) => JSON.stringify(value).replaceAll("<", "\\u003c");
  const { characters, stories, mores, common, album } = content;
  const reunion = content.game.affinity.reunion;
  const talk = (t: Content["mores"][number]["chats"][number]) => [t.text, ...t.answers.flatMap((a) => [a.text, a.reply])];

  // 글 묶음
  swapUntil("chapters=[[[", ",after=[[[", `chapters=${js(stories.map((s) => s.titles.map((t) => [t])))}`);
  swapUntil(",after=[[[", "\n", `,after=${js(mores.map((m) => m.secondLife.map((z) => [z.title, z.intro, z.line, ...z.answers.map((a) => `${a.text}/${FACE_NAMES.indexOf(a.face)}${a.reply}`), z.outro])))}`);
  swapUntil("const N=[", "\n", `const N=${js(characters.map((c) => c.name))},job=${js(characters.map((c) => c.role))},feel=${js(album.faces)},arc=${js(characters.map((c) => c.arc))},desc=${js(characters.map((c) => c.summary))}`);
  swapUntil("const ending=[", "\n", `const ending=${js(characters.map((c) => content.endings.filter((e) => e.character === c.id).map((e) => e.title)))}`);
  swapUntil("const other=[", "\nlet db", `const other=${js(mores.map((m) => [m.endings.companion, m.endings.farewell]))}`);
  swapUntil(",Q=['", "\n", `,Q=${js(characters.map((c) => c.line))}`);
  swapUntil("const paths=[", "const talks=[", "");
  swapUntil("const talks=[", "\nfunction thread", `const talks=${js(mores.map((m) => m.chats.map(talk)))}`);
  swapUntil("const plans=[", "\nconst hook", `const plans=${js(mores.map((m) => m.daily.dates.map((d) => d.place)))}`);
  swapUntil("const hook=[", "\nconst dates", `const hook=${js(mores.map((m) => m.daily.first))}`);
  swapUntil("const dates=[", "\nfunction free", `const dates=${js(mores.map((m) => m.daily.dates.map((d) => d.line)))}`);
  swapUntil("const letters=[", ",tones=", `const letters=${js(mores.map((m) => m.contacts.map(talk)))}`);
  swapUntil("const lines=[[", "[n]\n", `const lines=${js(common.opening)}`);
  swapUntil(":['스물다섯 번째 생일','강변의 약속'", "[k-28]", `:${js(album.scenes)}`);
  swap("['내 생일에 찾아온 저승사자','저승사자를 꼬셔야 한다고?'][e]:e<9?chapters[r][e-2][0]:e===9?'죽음보다 오래된 사랑':e<13?after[r][e-10][0]:'두 사람의 일상')+b(", "common.titles[e]:e<9?chapters[r][e-2][0]:e===9?common.titles[2]:e<13?after[r][e-10][0]:'두 사람의 일상')+b(");
  swap("['내 생일에 찾아온 저승사자','저승사자를 꼬셔야 한다고?'][e]:e<9?chapters[r][e-2][0]:e===9?'죽음보다 오래된 사랑'", "common.titles[e]:e<9?chapters[r][e-2][0]:e===9?common.titles[2]");
  swap("'프롤로그 · 내 생일에 찾아온 저승사자'", "'프롤로그 · '+common.titles[0]");

  // 1·2·10화와 일상
  const runtime = RUNTIME.replace("%STORY%", () => js(stories.map(({ titles: _titles, ...story }) => story)))
    .replace("%COMMON%", () => js({ ...common, titles: content.game.commonEpisodes.map((e) => e.title) }))
    .replace("%LAST%", () => js(mores.map((m) => m.lastNight)))
    .replaceAll("%REUNION%", String(reunion))
    .replace("%NEED%", String(content.game.affinity.hearts))
    .replace("%AGES%", () => js(characters.map((c) => c.age)));
  swap("function script(s){\n", runtime + "function script(s){\n");
  swapUntil("if(!e)return [t(28,", "\nif(e===1)", "if(!e)return shared(s,common.episode1)");
  swapUntil("if(e===1)return [t(8,", "\nif(e===9)", "if(e===1)return [...shared(s,common.episode2),q(30,common.choosePartner,...arc)]");
  swapUntil("let high=h>=65\nreturn [", "\nif(e>=13)", `let high=secret(r)?ready(s):h>=${reunion},T=common.episode10,L=lastNight[r]
return [t(30,T.opening),t(30,T.rule,'제49조 부칙'),...recall(s,story[r].ten,k+1),he(4,L.fear),he(high?6:0,high?L.confession:T.notInLove),
q(k+6,T.question+(secret(r)?'':'　♥ '+h+' / ${reunion}'),T.confess,L.companionAnswer,T.farewell),
t(end===0?k+6:30,end===0?T.reunion:(v===0?T.confessionFailed+' ':'')+(other[r]?.[end-1]||'')),...(end<0?[]:recall(s,story[r].ends[end],end===0?k+6:30)),t(end===0?[31,7,15,21][r]:30,ending[r][end]||'','결말')]}`);
  swap("if(e>=13)return free(s)\n", "if(e>=13)return free(s)\nif(e<9)return scenes(s)\n");
  swapUntil("let line=(e<9?", ",[name,intro", "let line=after[r][e-10]");
  swapUntil("scene=e===3&&r===2?", "\nlet prefix=", "scene=e===10&&r===0?31:k,face=[1,2,5][e-10]");
  swapUntil("let prefix=", "\nlet branch=", "let prefix=e===10?common.secondLifeOpening:''");
  swapUntil("let branch=[];", "return [...branch,", "");
  swap("return [...branch,", "return [");
  swap("t(scene,intro,name),he(face,x)", "t(scene,intro,name),...(e===10?recall(s,story[r].after,scene):[]),he(face,x)");
  swap("'어떻게 답할까?'", "common.secondLifeQuestion");
  swapUntil("['어제 남긴 쪽지가", "[extra%3]", "common.daily.mornings");
  swap("'오늘은 어디에 갈까?'", "common.daily.question");
  swapUntil("['그날의 사진에", "[extra%3]", "common.daily.nights");
  swap("s.h[r]<65?2:j", "!ready(s)?2:j");
  swap("호감도 65 이상에서 사랑을", `호감도 ${reunion} 이상에서 사랑을`);

  // ♥ 선택이 있는 이야기는 점수 대신 관계를 말로 보여준다
  swap("N[r]+' <em>♥ '+s.h[r]+'</em>'", "N[r]+(secret(r)?'':' <em>♥ '+s.h[r]+'</em>')");
  swap("'　<em>♥ '+(s?.h[j]||0)+'</em>", "'　<em>'+bond(j,s?.h[j]||0)+'</em>");
  swap("<em>♥ '+h+' / 100</em>", "<em>'+bond(i,h)+(secret(i)?'':' / 100')+'</em>");
  swap("'♥ '+(s?.h[j]||0))+'<div class=seals>'", "bond(j,s?.h[j]||0))+'<div class=seals>'");
  swap("msg('♥ +2')", "msg(secret(actor)?'♥':'♥ +2')");
  swap("msg(N[i]+' ♥ +'+bump)", "msg(N[i]+(secret(i)?' ♥':' ♥ +'+bump))");
  swap("msg('♥ '+N[r]+' +'+gain)", "if(!secret(r))msg('♥ '+N[r]+' +'+gain)");
  swap("if(!z){let good=s.end===0;", "if(!z){let good=s.end===0,more=afterword(s);");
  swap("+(good?'그가 나를 잊은 뒤의", "+(more&&!good?more[0]:good?'그가 나를 잊은 뒤의");
  swap("+b('마지막 선택 다시 보기','retry()')", "+(more&&!good?more[1]:'')+b('마지막 선택 다시 보기','retry()')");

  // 저장 상태
  swap("a:[],end:-1,extra:0};save()", "a:[],c:[],v:VER,end:-1,extra:0};save()");
  swap("function retry(){s.l=4;s.end=-1;", "function retry(){s.end=-1;s.l=script(s).findIndex(z=>z.o);");
  swap("let a=d.run;if(a&&", "let a=d.run;upgrade(a);if(a&&");
  swap("!good(a.l,20)", "!good(a.l,200)||!Array.isArray(a.c)||!a.c.every(i=>i===null||good(i,2))");
  swap("setupPhone()\nrender();showTitle()", "setupPhone()\nupgrade(s)\nrender();showTitle()");
  // 선택
  swap("s.a[e]=j\nif(e<2)", "if(z.extra){(s.c||=[])[e]=j;msg('✦ 이 선택은 이야기에 남아요');s.l++;save();render();return}\ns.a[e]=j\nif(e<2)");
  swapUntil("let gain=[13,8,3][", ";gain=Math.min", "let gain=z.g?z.g[j]:4");
  swap(":auto?'선택 후 자동 진행':'CHOICE')", ":z.extra?'기억되는 선택':auto?'선택 후 자동 진행':'CHOICE')");
  // 음성이 있는 대사에만 음성 버튼
  swap("((N.includes(z.w)||s.e===0&&z.w==='낯선 남자')?", "(dubBank[z.w==='낯선 남자'?0:N.indexOf(z.w)]?.[z.x]?");
  swap("'　 /　 '+job[i]+'</small><h2>'+N[i]+'</h2><p>'+desc[i]", "'　 /　 '+job[i]+'</small><h2>'+N[i]+'</h2><p class=dim>외형 나이 '+ages[i]+'세</p><p>'+desc[i]");

  // claude.ai 페이지에서는 브라우저 확인 창과 파일 저장이 막히므로 게임 안에서 처리한다
  swap("<style>", `<meta name="claude:search" content="여성향 연애 시뮬레이션 게임. 49일의 시한을 받은 주인공이 저승사자 네 명 중 한 명과 사랑에 빠지는 이야기를 읽고 선택지를 골라 결말 12종을 모은다. 세로형 모바일 화면, 밤하늘과 금빛의 일러스트, 한국어 음성."><style>${DIALOG_CSS}\n`);
  swap("function start(){let v=", "async function start(){let v=");
  swap("!confirm('현재 진행과 대화를 새로 시작할까요? 앨범과 엔딩은 유지돼요.')", "!await ask('현재 진행과 대화를 새로 시작할까요? 앨범과 엔딩은 유지돼요.','새로 시작')");
  swap("!confirm('현재 진행과 수집 기록을 불러온 파일로 교체할까요?')", "!await ask('현재 진행과 수집 기록을 불러온 파일로 교체할까요?','불러오기')");
  swap("function exportSave(){", "function exportSave(){if(saver)return void saver.save({filename:'49-nights-save.json',data:JSON.stringify({version:3,data:db})}).catch(()=>msg('저장 파일을 만들지 않았어요'));");

  // 스마트폰 화면. 게임이 창이 아니라 폰 화면의 높이를 기준으로 배치되게 바꾼다.
  const styleEnd = html.indexOf("</style>");
  html = html.slice(0, styleEnd).replace(/(\d)dvh/g, (m, n: string, at: number, all: string) => (all.slice(at - 9, at + 1).includes("height:10") ? m : `${n}cqh`)).replace(/@media\(max-height:/g, "@container screen (max-height:") + PHONE_CSS + html.slice(styleEnd);
  swap("const root=document.getElementById('root'),bar=document.getElementById('bar'),box=document.getElementById('box'),toast=document.getElementById('toast')\n", "const root=document.getElementById('root'),bar=document.getElementById('bar'),box=document.getElementById('box'),toast=document.getElementById('toast')\n" + PHONE_JS);

  // 새 인물 그림. 눈 깜박임용 그림은 새 얼굴과 맞지 않으므로 같은 그림으로 덮는다.
  if (portraits.some(Boolean)) {
    const start = once("const art=[") + "const art=".length;
    const end = html.indexOf("],chapters=", start) + 1;
    const pictures = JSON.parse(html.slice(start, end)) as string[];
    portraits.forEach((p, i) => p?.forEach((image, face) => (pictures[i * 7 + face] = image)));
    html = html.slice(0, start) + JSON.stringify(pictures) + html.slice(end);
    const from = once("const painted=[") + "const painted=".length;
    const to = html.indexOf("],cinemaImages=", from) + 1;
    const lids = JSON.parse(html.slice(from, to)) as string[];
    portraits.forEach((p, i) => p && (lids[i + 1] = p[0]!));
    html = html.slice(0, from) + JSON.stringify(lids) + html.slice(to);
  }
  return html;
}

/** 게임에 음성이 들어 있지만 지금 글에서는 쓰이지 않는 대사. 글자를 고치면 여기에 걸린다. */
export function unusedVoices(html: string, content: Content): string[] {
  const start = html.indexOf("const dubBank=[");
  const bank = html.slice(start, html.indexOf("\n", start));
  const texts = [...bank.matchAll(/"((?:[^"\\]|\\.)+)":\[[\d.]+,"/g)].map((m) => JSON.parse(`"${m[1]}"`) as string);
  if (!texts.length) throw new Error("원본에서 음성 목록을 찾지 못했어요");
  const used = new Set<string>();
  const collect = (value: unknown): void => {
    if (typeof value === "string") used.add(value);
    else if (value && typeof value === "object") Object.values(value).forEach(collect);
  };
  collect(content);
  return texts.filter((t) => !used.has(t));
}
