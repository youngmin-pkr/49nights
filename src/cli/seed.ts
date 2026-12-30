import { loadContentOrExit } from "../content/load.ts";
import { validate } from "../content/validate.ts";
import { connect } from "../db/connect.ts";
import { seed } from "../db/seed.ts";

const content = loadContentOrExit();
const { errors } = validate(content);
if (errors.length) {
  console.error(`오류가 있어 넣지 않았어요.\n${errors.join("\n")}`);
  process.exit(1);
}
const client = await connect();
try {
  const hash = await seed(client, content);
  console.log(`콘텐츠 ${hash.slice(0, 12)}를 데이터베이스에 넣었어요`);
} finally {
  await client.end();
}
