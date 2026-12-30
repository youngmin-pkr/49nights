import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import type { Content } from "../content/load.ts";
import { FACE_NAMES } from "./parse.ts";

/**
 * art/<인물 id>/<표정 이름>.png를 읽어 게임용 크기로 줄인다. 결과는 인물 순서대로 그림 7장(data URL)이고,
 * 새 그림이 없는 인물은 null이다. 얼굴이 섞이지 않게 한 인물의 7장이 모두 있어야 바꾼다.
 */
export async function readArt(root: string, content: Content): Promise<(string[] | null)[]> {
  return Promise.all(content.characters.map(async (c) => {
    const dir = join(root, c.id);
    const files = existsSync(dir) ? readdirSync(dir).map((f) => f.normalize("NFC")).filter((f) => /\.(png|jpe?g|webp)$/i.test(f)) : [];
    if (!files.length) return null;
    const missing = FACE_NAMES.filter((face) => !files.some((f) => f.replace(/\.\w+$/, "") === face));
    if (missing.length) throw new Error(`art/${c.id}에 ${missing.join("·")} 그림이 없어요. ${FACE_NAMES.join("·")} 7장이 모두 있어야 해요`);
    return Promise.all(FACE_NAMES.map(async (face) => {
      const file = readdirSync(dir).find((f) => f.normalize("NFC").replace(/\.\w+$/, "") === face)!;
      const image = await sharp(join(dir, file)).resize(720, 1080, { fit: "cover", position: "top" }).webp({ quality: 84 }).toBuffer();
      return `data:image/webp;base64,${image.toString("base64")}`;
    }));
  }));
}
