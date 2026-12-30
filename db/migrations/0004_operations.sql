-- 라이브 운영: 공지, 강제 업데이트, 문의, 분석 이벤트, 탈퇴

CREATE TABLE game.notices (
  id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  locale    text NOT NULL DEFAULT 'ko',
  title     text NOT NULL,
  body      text NOT NULL,
  starts_at timestamptz NOT NULL,
  ends_at   timestamptz,
  CHECK (ends_at > starts_at)
);

-- 앱을 켤 때 확인한다. min_version보다 낮으면 업데이트 안내, maintenance가 있으면 점검 안내.
CREATE TABLE game.client_versions (
  platform    text PRIMARY KEY CHECK (platform IN ('ios', 'android', 'web')),
  min_version text NOT NULL CHECK (min_version ~ '^\d+\.\d+\.\d+$'),
  maintenance text
);

CREATE TABLE game.support_tickets (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES game.users,
  category    text NOT NULL CHECK (category IN ('payment', 'refund', 'bug', 'account', 'other')),
  body        text NOT NULL CHECK (char_length(body) <= 4000),
  answer      text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  answered_at timestamptz
);
CREATE INDEX support_tickets_user ON game.support_tickets (user_id);
CREATE INDEX support_tickets_open ON game.support_tickets (created_at) WHERE answered_at IS NULL;

-- 몇 화에서 그만두는지, 어떤 선택지를 고르는지 보는 용도. 개인정보를 payload에 넣지 않는다.
CREATE TABLE game.events (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id        uuid NOT NULL REFERENCES game.users,
  name           text NOT NULL CHECK (name IN ('session_start', 'episode_start', 'episode_end', 'choice', 'route_select', 'ending', 'shop_open', 'paywall_view')),
  client_version text NOT NULL,
  payload        jsonb NOT NULL DEFAULT '{}' CHECK (pg_column_size(payload) < 4096),
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX events_name_time ON game.events (name, created_at);
CREATE INDEX events_user ON game.events (user_id);

CREATE FUNCTION game.request_deletion(p_user uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE game.users SET status = 'deleting', deletion_requested_at = now()
  WHERE id = p_user AND status IN ('pending', 'active');
  IF NOT FOUND THEN
    RAISE EXCEPTION 'user_not_deletable';
  END IF;
END $$;

-- 유예 기간 안에 마음을 바꾼 경우. pending으로 돌리므로 activate_user를 다시 거친다.
CREATE FUNCTION game.cancel_deletion(p_user uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE game.users SET status = 'pending', deletion_requested_at = NULL WHERE id = p_user AND status = 'deleting';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'user_not_deleting';
  END IF;
END $$;

-- 매일 한 번 돌리는 작업. 유예가 끝난 계정의 개인정보와 플레이 기록을 지운다.
-- 전자상거래법상 보존 대상인 결제·재화 기록과 문의(분쟁) 기록은 로그인 정보와 끊긴 익명 id로만 남는다.
CREATE FUNCTION game.purge_deleted_users() RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  target uuid;
  purged int := 0;
BEGIN
  FOR target IN
    SELECT id FROM game.users
    WHERE status = 'deleting' AND deletion_requested_at <= now() - make_interval(
      days => (SELECT value FROM game.policies WHERE key = 'deletion_grace_days'))
    FOR UPDATE SKIP LOCKED
  LOOP
    DELETE FROM game.identities WHERE user_id = target;
    DELETE FROM game.consents WHERE user_id = target;
    DELETE FROM game.guardian_consents WHERE user_id = target;
    DELETE FROM game.saves WHERE user_id = target;
    DELETE FROM game.user_pictures WHERE user_id = target;
    DELETE FROM game.user_endings WHERE user_id = target;
    DELETE FROM game.events WHERE user_id = target;
    DELETE FROM game.support_tickets WHERE user_id = target AND category NOT IN ('payment', 'refund');
    UPDATE game.users SET status = 'deleted', deleted_at = now(), birth_date = NULL WHERE id = target;
    purged := purged + 1;
  END LOOP;
  RETURN purged;
END $$;
