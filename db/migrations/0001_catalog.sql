-- 카탈로그: content/와 story/ 폴더에서 넣는 게임 데이터. 사람이 직접 고치지 않는다 (npm run db:seed).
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
  -- 게임과 세이브가 쓰는 인물 번호 (0 무진, 1 이안, 2 서율, 3 하람)
  sort_order int NOT NULL,
  is_active  boolean NOT NULL DEFAULT true
);

CREATE TABLE catalog.episodes (
  id        text PRIMARY KEY,
  route     text NOT NULL,
  -- 1~10화 본편, 11~13화 두 번째 생
  number    int NOT NULL CHECK (number >= 1),
  title     text NOT NULL,
  is_active boolean NOT NULL DEFAULT true
);
CREATE UNIQUE INDEX episodes_route_number ON catalog.episodes (route, number) WHERE is_active;

CREATE TABLE catalog.endings (
  id           text PRIMARY KEY,
  -- 세이브의 ends에 기록되는 번호: 인물 번호 × 3 + 결말 번호
  slot         int NOT NULL,
  character_id text NOT NULL REFERENCES catalog.characters,
  type         text NOT NULL CHECK (type IN ('reunion', 'companion', 'farewell')),
  title        text NOT NULL,
  is_active    boolean NOT NULL DEFAULT true
);

-- 앨범
CREATE TABLE catalog.pictures (
  id           text PRIMARY KEY,
  -- 세이브의 seen에 기록되는 그림 번호
  slot         int NOT NULL,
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
