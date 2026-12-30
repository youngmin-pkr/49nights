import { existsSync } from "node:fs";
import pg from "pg";

export async function connect(): Promise<pg.Client> {
  if (!process.env.DATABASE_URL && existsSync(".env")) process.loadEnvFile(".env");
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL이 없어요. .env.example을 .env로 복사하세요.");
  const client = new pg.Client({ connectionString });
  await client.connect();
  return client;
}
