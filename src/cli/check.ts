import { loadContentOrExit } from "../content/load.ts";

const { characters, stories, endings, pictures } = loadContentOrExit();
stories.forEach((story, r) => {
  const lines = Object.values(story.eps).flat();
  const recalled = [...lines, ...story.ten, ...story.after, ...story.ends.flat()].filter((z) => z.if).length;
  const letters = lines.reduce((n, z) => n + z.x.length + (z.o?.join("").length ?? 0), 0);
  console.log(`${characters[r]!.name}  3~9화 ${letters.toLocaleString()}자 · 기억되는 선택 ${lines.filter((z) => z.extra).length}개 · 지난 선택에 따라 달라지는 줄 ${recalled}개`);
});
console.log(`결말 ${endings.length}개, 앨범 ${pictures.length}장\n통과`);
