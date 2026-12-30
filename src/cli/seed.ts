import { loadContentOrExit } from "../content/load.ts";
import { connect } from "../db/connect.ts";
import { seed } from "../db/seed.ts";

const content = loadContentOrExit();
const client = await connect();
try {
  const hash = await seed(client, content);
  console.log(`콘텐츠 ${hash.slice(0, 12)}를 데이터베이스에 넣었어요`);
} finally {
  await client.end();
}
