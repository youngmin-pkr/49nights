-- 유저, 동의, 세이브, 수집 기록
CREATE SCHEMA game;

-- 운영 정책 값. 법무 검토 결과에 따라 배포 없이 바꿀 수 있다.
CREATE TABLE game.policies (
  key   text PRIMARY KEY,
  value int NOT NULL,
  note  text NOT NULL
);
INSERT INTO game.policies VALUES
  ('guardian_consent_under_age', 18, '이 나이 미만은 보호자 동의가 있어야 가입 완료. 출시 전 법무 확인 필요'),
  ('deletion_grace_days', 7, '탈퇴 신청 후 개인정보를 지우기까지의 유예 기간(일)'),
  ('save_slots', 10, '계정당 세이브 슬롯 수');

CREATE TABLE game.users (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- 스토어 결제에 넘기는 익명 id (애플 appAccountToken, 구글 obfuscatedAccountId). 내부 id를 노출하지 않는다.
  store_account_token   uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  status                text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'suspended', 'deleting', 'deleted')),
  birth_date            date CHECK (birth_date > '1900-01-01'),
  locale                text NOT NULL DEFAULT 'ko',
  created_at            timestamptz NOT NULL DEFAULT now(),
  deletion_requested_at timestamptz,
  deleted_at            timestamptz,
  CHECK ((status = 'deleting') = (deletion_requested_at IS NOT NULL AND deleted_at IS NULL)),
  CHECK ((status = 'deleted') = (deleted_at IS NOT NULL)),
  CHECK (status <> 'deleted' OR birth_date IS NULL)
);

-- 한 유저가 여러 로그인 수단을 연결할 수 있다. 비밀번호는 저장하지 않는다.
CREATE TABLE game.identities (
  provider   text NOT NULL CHECK (provider IN ('guest', 'apple', 'google', 'kakao')),
  subject    text NOT NULL,
  user_id    uuid NOT NULL REFERENCES game.users,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (provider, subject)
);
CREATE INDEX identities_user ON game.identities (user_id);

-- 약관·개인정보·야간 푸시 등의 동의 이력. 철회도 새 줄로 남긴다.
CREATE TABLE game.consents (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES game.users,
  kind       text NOT NULL CHECK (kind IN ('terms', 'privacy', 'marketing_push', 'night_push', 'consumption_data')),
  version    text NOT NULL,
  granted    boolean NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX consents_user ON game.consents (user_id, kind, id DESC);

-- 보호자 동의 사실만 남기고 보호자의 연락처·이름은 저장하지 않는다.
CREATE TABLE game.guardian_consents (
  user_id          uuid PRIMARY KEY REFERENCES game.users,
  method           text NOT NULL,
  verification_ref text NOT NULL,
  created_at       timestamptz NOT NULL DEFAULT now()
);

-- 가입 완료. 필수 동의와 보호자 동의를 여기서 한 번에 확인한다.
CREATE FUNCTION game.activate_user(p_user uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  u game.users;
  min_age int;
BEGIN
  SELECT * INTO u FROM game.users WHERE id = p_user FOR UPDATE;
  IF u.status IS DISTINCT FROM 'pending' THEN
    RAISE EXCEPTION 'user_not_pending';
  END IF;
  IF u.birth_date IS NULL THEN
    RAISE EXCEPTION 'birth_date_required';
  END IF;
  IF (SELECT count(*) FROM (
        SELECT DISTINCT ON (kind) kind, granted FROM game.consents
        WHERE user_id = p_user AND kind IN ('terms', 'privacy') ORDER BY kind, id DESC
      ) latest WHERE granted) < 2 THEN
    RAISE EXCEPTION 'required_consent_missing';
  END IF;
  SELECT value INTO STRICT min_age FROM game.policies WHERE key = 'guardian_consent_under_age';
  -- 나이는 서버 시간대와 무관하게 한국 날짜로 센다
  IF (now() AT TIME ZONE 'Asia/Seoul')::date < (u.birth_date + make_interval(years => min_age))::date
     AND NOT EXISTS (SELECT 1 FROM game.guardian_consents WHERE user_id = p_user) THEN
    RAISE EXCEPTION 'guardian_consent_required';
  END IF;
  UPDATE game.users SET status = 'active' WHERE id = p_user;
END $$;

CREATE TABLE game.saves (
  user_id      uuid NOT NULL REFERENCES game.users,
  slot         int NOT NULL CHECK (slot >= 1),
  revision     int NOT NULL DEFAULT 1,
  player_name  text NOT NULL CHECK (char_length(player_name) BETWEEN 1 AND 10),
  -- 진행 중인 화와 인물. 새 이야기를 시작하기 전이면 비어 있고, 14는 재회 뒤의 일상이다
  episode      int CHECK (episode BETWEEN 1 AND 14),
  character_id text REFERENCES catalog.characters,
  content_hash text NOT NULL REFERENCES catalog.releases,
  -- 게임의 '저장 파일 내보내기'에 들어가는 data와 같은 내용
  state        jsonb NOT NULL CHECK (pg_column_size(state) < 262144),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, slot)
);

CREATE TABLE game.user_pictures (
  user_id     uuid NOT NULL REFERENCES game.users,
  picture_id  text NOT NULL REFERENCES catalog.pictures,
  unlocked_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, picture_id)
);

CREATE TABLE game.user_endings (
  user_id    uuid NOT NULL REFERENCES game.users,
  ending_id  text NOT NULL REFERENCES catalog.endings,
  cleared_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, ending_id)
);

-- 저장. p_expected_revision이 지금 값과 다르면 다른 기기가 먼저 저장한 것이므로 덮어쓰지 않는다.
-- 새 슬롯은 0을 넘긴다. 앨범·결말 수집 기록도 세이브에서 함께 뽑아 계정에 남긴다.
CREATE FUNCTION game.write_save(
  p_user uuid, p_slot int, p_expected_revision int, p_content_hash text, p_state jsonb
) RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  new_revision int;
  -- 게임은 화와 인물을 0부터 센다. 인물을 고르기 전에는 r이 -1이다.
  v_name text := p_state->>'name';
  v_episode int := (p_state->'run'->>'e')::int + 1;
  v_character text;
BEGIN
  -- 탈퇴 처리와 겹쳐 지운 뒤에 다시 저장되는 일을 막는다
  PERFORM 1 FROM game.users WHERE id = p_user AND status = 'active' FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'user_not_active';
  END IF;
  IF p_slot > (SELECT value FROM game.policies WHERE key = 'save_slots') THEN
    RAISE EXCEPTION 'slot_out_of_range';
  END IF;
  IF jsonb_typeof(p_state->'seen') IS DISTINCT FROM 'object' OR jsonb_typeof(p_state->'ends') IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'invalid_state';
  END IF;
  SELECT id INTO v_character FROM catalog.characters WHERE is_active AND sort_order = (p_state->'run'->>'r')::int;
  IF v_episode >= 3 AND v_character IS NULL THEN
    RAISE EXCEPTION 'invalid_state';
  END IF;
  IF p_expected_revision = 0 THEN
    INSERT INTO game.saves (user_id, slot, player_name, episode, character_id, content_hash, state)
    VALUES (p_user, p_slot, v_name, v_episode, v_character, p_content_hash, p_state)
    ON CONFLICT DO NOTHING RETURNING revision INTO new_revision;
  ELSE
    UPDATE game.saves SET revision = revision + 1, player_name = v_name, episode = v_episode,
      character_id = v_character, content_hash = p_content_hash, state = p_state, updated_at = now()
    WHERE user_id = p_user AND slot = p_slot AND revision = p_expected_revision
    RETURNING revision INTO new_revision;
  END IF;
  IF new_revision IS NULL THEN
    RAISE EXCEPTION 'save_conflict';
  END IF;

  INSERT INTO game.user_pictures (user_id, picture_id)
  SELECT p_user, id FROM catalog.pictures WHERE is_active AND p_state->'seen' ? slot::text ON CONFLICT DO NOTHING;
  INSERT INTO game.user_endings (user_id, ending_id)
  SELECT p_user, id FROM catalog.endings WHERE is_active AND p_state->'ends' ? slot::text ON CONFLICT DO NOTHING;
  RETURN new_revision;
END $$;
