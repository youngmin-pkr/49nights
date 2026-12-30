import type { Content } from "../content/load.ts";

const RUNTIME = `
const story=%STORY%,ages=%AGES%,VER=62
function chose(s,tag){let [e,x,o]=story[s.r].tags[tag];return ((x?s.c?.[e]:s.a[e])||0)===o}
function shown(s,l){return l.filter(z=>(!z.if||chose(s,z.if))&&(!z.on||((z.on[0]?s.c?.[s.e]:s.a[s.e])||0)===z.on[1]))}
function scenes(s){let k=s.r*7,p=k;return shown(s,story[s.r].eps[s.e]).map(z=>{p=z.p??(z.f!==undefined?k+z.f:p);return {p,x:z.x,w:z.w==='나'?db.name:z.w||'',o:z.o||null,g:z.g,extra:z.extra}})}
function recall(s,l,p){return shown(s,l).map(z=>({p:z.f!==undefined?s.r*7+z.f:p,x:z.x,w:z.w||'',o:null}))}
function upgrade(a){if(!a||a.v===VER)return;a.v=VER;a.c=[];if(!Array.isArray(a.a))return
if(a.e>1&&a.e<9){if(Number.isInteger(a.a[a.e]))a.e++;a.l=0}
if(a.e===9)a.l=a.end>=0?script(a).length:0
if(a.e===10)a.l=0}
`;

/** 원본 게임(6.1)의 3~11화를 story/ 대본으로 바꾼 HTML을 만든다. 원본이 달라 바꿀 곳을 못 찾으면 멈춘다. */
export function patchGame(html: string, content: Content): string {
  const swap = (from: string, to: string) => {
    const parts = html.split(from);
    if (parts.length !== 2) throw new Error(`원본에서 바꿀 곳을 ${parts.length - 1}번 찾았어요: ${from.slice(0, 60)}`);
    html = parts.join(to);
  };
  const data = JSON.stringify(content.stories.map(({ titles: _titles, ...story }) => story)).replaceAll("<", "\\u003c");
  const ages = JSON.stringify(content.characters.map((c) => c.age));
  const reunion = content.game.affinity.reunion;

  swap("function script(s){\n", RUNTIME.replace("%STORY%", () => data).replace("%AGES%", () => ages) + "function script(s){\n");
  swap("if(e>=13)return free(s)\n", "if(e>=13)return free(s)\nif(e<9)return scenes(s)\n");
  swap("'제49조 부칙'),he(4,", "'제49조 부칙'),...recall(s,story[r].ten,k+1),he(4,");
  swap(",t(end===0?[31,7,15,21][r]:30,ending[r][end]||'','결말')", ",...(end<0?[]:recall(s,story[r].ends[end],end===0?k+6:30)),t(end===0?[31,7,15,21][r]:30,ending[r][end]||'','결말')");
  swap("t(scene,intro,name),he(face,x)", "t(scene,intro,name),...(e===10?recall(s,story[r].after,scene):[]),he(face,x)");
  // 재회 기준 호감도
  swap("let high=h>=65\n", `let high=h>=${reunion}\n`);
  swap("s.h[r]<65?2:j", `s.h[r]<${reunion}?2:j`);
  swap("+h+' / 65'", `+h+' / ${reunion}'`);
  swap("호감도 65 이상에서 사랑을", `호감도 ${reunion} 이상에서 사랑을`);
  // 저장 상태
  swap("a:[],end:-1,extra:0};save()", "a:[],c:[],v:VER,end:-1,extra:0};save()");
  swap("function retry(){s.l=4;s.end=-1;", "function retry(){s.end=-1;s.l=script(s).findIndex(z=>z.o);");
  swap("let a=d.run;if(a&&", "let a=d.run;upgrade(a);if(a&&");
  swap("!good(a.l,20)", "!good(a.l,200)||!Array.isArray(a.c)||!a.c.every(i=>i===null||good(i,2))");
  swap("setupPhone()\nrender();showTitle()", "setupPhone()\nupgrade(s)\nrender();showTitle()");
  // 선택
  swap("s.a[e]=j\nif(e<2)", "if(z.extra){(s.c||=[])[e]=j;msg('✦ 이 선택은 이야기에 남아요');s.l++;save();render();return}\ns.a[e]=j\nif(e<2)");
  html = html.replace(/let gain=\[13,8,3\]\[.*?\]\|\|4;gain=/, () => "let gain=z.g?z.g[j]:4;gain=");
  if (!html.includes("let gain=z.g?")) throw new Error("원본에서 점수 계산을 찾지 못했어요");
  swap(":auto?'선택 후 자동 진행':'CHOICE')", ":z.extra?'기억되는 선택':auto?'선택 후 자동 진행':'CHOICE')");
  // 음성이 있는 대사에만 음성 버튼
  swap("((N.includes(z.w)||s.e===0&&z.w==='낯선 남자')?", "(dubBank[z.w==='낯선 남자'?0:N.indexOf(z.w)]?.[z.x]?");
  swap("'　 /　 '+job[i]+'</small><h2>'+N[i]+'</h2><p>'+desc[i]", "'　 /　 '+job[i]+'</small><h2>'+N[i]+'</h2><p class=dim>외형 나이 '+ages[i]+'세</p><p>'+desc[i]");
  return html;
}
