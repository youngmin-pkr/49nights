import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { basename, join, relative } from "node:path";
import { parse } from "yaml";
import { z } from "zod";
import { Asset, Cg, Character, Ending, Episode, Game, Product, Unlockable } from "./schema.ts";
import type { Content } from "./schema.ts";

export const CONTENT_DIR = join(import.meta.dirname, "../../content");

/** CLI용: 형식 오류는 개발자용 스택 없이 내용만 보여주고 끝낸다. */
export function loadContentOrExit(): Content {
  try {
    return loadContent();
  } catch (e) {
    console.error((e as Error).message);
    process.exit(1);
  }
}

/** YAML을 읽어 형식을 검사한다. 문제가 있으면 파일별로 모아 한 번에 알려준다. */
export function loadContent(dir = CONTENT_DIR): Content {
  const errors: string[] = [];

  function read<T>(path: string, schema: z.ZodType<T>): T {
    const name = relative(dir, path);
    try {
      const result = schema.safeParse(parse(readFileSync(path, "utf8")));
      if (result.success) return result.data;
      errors.push(`${name}\n${z.prettifyError(result.error)}`);
    } catch (e) {
      errors.push(`${name}\n${(e as Error).message}`);
    }
    return undefined as T; // errors가 있으면 아래에서 throw하므로 밖으로 나가지 않는다
  }

  const episodeFiles = readdirSync(join(dir, "episodes"), { recursive: true, encoding: "utf8" })
    .filter((f) => f.endsWith(".yaml"))
    .sort()
    .map((f) => join(dir, "episodes", f));

  const content: Content = {
    game: read(join(dir, "game.yaml"), Game),
    characters: read(join(dir, "characters.yaml"), z.array(Character)),
    endings: read(join(dir, "endings.yaml"), z.array(Ending)),
    cgs: read(join(dir, "cgs.yaml"), z.array(Cg)),
    assets: read(join(dir, "assets.yaml"), z.array(Asset)),
    unlockables: read(join(dir, "unlockables.yaml"), z.array(Unlockable)),
    products: read(join(dir, "products.yaml"), z.array(Product)),
    episodes: episodeFiles.map((path) => {
      const episode = read(path, Episode);
      if (episode && episode.id !== basename(path, ".yaml")) {
        errors.push(`${relative(dir, path)}\n파일 이름과 id(${episode.id})가 달라요`);
      }
      return episode;
    }),
  };
  if (errors.length) throw new Error(`콘텐츠 형식 오류 ${errors.length}건\n\n${errors.join("\n\n")}`);
  return content;
}

export function sha256(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}
