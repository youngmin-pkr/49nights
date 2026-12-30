-- 카탈로그: content/ 폴더에서 넣는 게임 데이터. 사람이 직접 고치지 않는다 (npm run db:seed).
-- 출시 후 빠진 항목도 지우지 않고 is_active = false로 둔다. 이미 가진 유저의 기록이 깨지지 않게 하기 위해서다.
CREATE SCHEMA catalog;

CREATE TABLE catalog.releases (
  content_hash text PRIMARY KEY,
  seeded_at    timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE catalog.characters (
  id         text PRIMARY KEY,
  name       text NOT NULL,
  sort_order int NOT NULL,
  is_active  boolean NOT NULL DEFAULT true
);

CREATE TABLE catalog.episodes (
  id        text PRIMARY KEY,
  route     text NOT NULL,
  night     int NOT NULL CHECK (night >= 1),
  title     text NOT NULL,
  is_active boolean NOT NULL DEFAULT true
);
CREATE UNIQUE INDEX episodes_route_night ON catalog.episodes (route, night) WHERE is_active;

CREATE TABLE catalog.endings (
  id           text PRIMARY KEY,
  character_id text NOT NULL REFERENCES catalog.characters,
  type         text NOT NULL CHECK (type IN ('happy', 'normal', 'bad')),
  title        text NOT NULL,
  is_active    boolean NOT NULL DEFAULT true
);

CREATE TABLE catalog.cgs (
  id           text PRIMARY KEY,
  title        text NOT NULL,
  character_id text REFERENCES catalog.characters,
  is_active    boolean NOT NULL DEFAULT true
);

CREATE TABLE catalog.unlockables (
  id         text PRIMARY KEY,
  kind       text NOT NULL CHECK (kind IN ('route', 'choice')),
  name       text NOT NULL,
  price_gems int NOT NULL CHECK (price_gems > 0),
  is_active  boolean NOT NULL DEFAULT true
);

CREATE TABLE catalog.products (
  id         text PRIMARY KEY,
  name       text NOT NULL,
  paid_gems  int NOT NULL CHECK (paid_gems > 0),
  bonus_gems int NOT NULL CHECK (bonus_gems >= 0),
  price_krw  int NOT NULL CHECK (price_krw > 0),
  is_active  boolean NOT NULL DEFAULT true
);
