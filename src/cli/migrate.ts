import { connect } from "../db/connect.ts";
import { migrate } from "../db/migrate.ts";

const client = await connect();
try {
  const applied = await migrate(client);
  console.log(applied.length ? `적용했어요:\n${applied.map((a) => `  - ${a}`).join("\n")}` : "이미 최신이에요");
} finally {
  await client.end();
}
