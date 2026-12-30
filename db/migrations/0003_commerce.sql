-- 재화와 결제. 잔액은 반드시 아래 함수로만 바뀐다.
--   paid  유상 다이아: 스토어에서 산 것. 환불 대상이라 따로 센다.
--   free  무상 다이아: 보너스·이벤트·보상
-- 쓸 때는 무상부터 쓴다. 그래야 쓰지 않은 유상 다이아가 남아 환불 계산이 명확하다.

CREATE TABLE game.wallets (
  user_id uuid PRIMARY KEY REFERENCES game.users,
  -- 다이아를 쓴 뒤 결제를 환불받으면 음수가 될 수 있다. 채워질 때까지 쓸 수 없다.
  paid    int NOT NULL DEFAULT 0,
  free    int NOT NULL DEFAULT 0 CHECK (free >= 0)
);

CREATE TABLE game.purchases (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid NOT NULL REFERENCES game.users,
  store          text NOT NULL CHECK (store IN ('google', 'apple')),
  -- 애플: transactionId, 구글: purchaseToken
  store_txn_id   text NOT NULL,
  product_id     text NOT NULL REFERENCES catalog.products,
  -- 구매 당시 지급량. 나중에 상품 구성이 바뀌어도 환불은 이 값으로 계산한다.
  paid_gems      int NOT NULL,
  bonus_gems     int NOT NULL,
  -- 스토어가 알려준 실제 결제 금액 (1/1,000,000 단위)
  currency       text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  price_micros   bigint NOT NULL CHECK (price_micros >= 0),
  is_test        boolean NOT NULL,
  purchased_at   timestamptz NOT NULL,
  granted_at     timestamptz NOT NULL DEFAULT now(),
  -- 구글 consume / 애플 finish까지 끝난 시각. NULL이 남아 있으면 재시도 대상.
  store_finished_at timestamptz,
  refunded_at    timestamptz,
  UNIQUE (store, store_txn_id)
);
CREATE INDEX purchases_user ON game.purchases (user_id);
CREATE INDEX purchases_unfinished ON game.purchases (granted_at) WHERE store_finished_at IS NULL;

CREATE TABLE game.user_unlocks (
  user_id       uuid NOT NULL REFERENCES game.users,
  unlockable_id text NOT NULL REFERENCES catalog.unlockables,
  unlocked_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, unlockable_id)
);

-- 재화 원장: 모든 증감 기록. 고치거나 지울 수 없다.
CREATE TABLE game.wallet_ledger (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id       uuid NOT NULL REFERENCES game.users,
  reason        text NOT NULL CHECK (reason IN ('purchase', 'refund', 'unlock', 'reward', 'support')),
  paid_delta    int NOT NULL,
  free_delta    int NOT NULL,
  purchase_id   uuid REFERENCES game.purchases,
  unlockable_id text REFERENCES catalog.unlockables,
  -- 같은 보상이 두 번 지급되지 않게 하는 이름. 예: attendance:2027-03-01
  grant_key     text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  CHECK ((reason IN ('purchase', 'refund')) = (purchase_id IS NOT NULL)),
  CHECK ((reason = 'unlock') = (unlockable_id IS NOT NULL)),
  CHECK ((reason IN ('reward', 'support')) = (grant_key IS NOT NULL)),
  UNIQUE (user_id, grant_key)
);
CREATE INDEX wallet_ledger_user ON game.wallet_ledger (user_id, id);

CREATE FUNCTION game.reject_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME;
END $$;
CREATE TRIGGER wallet_ledger_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON game.wallet_ledger
  FOR EACH STATEMENT EXECUTE FUNCTION game.reject_change();

-- 지갑을 잠그고 돌려준다. 같은 유저의 재화 처리는 여기서 한 줄로 선다.
CREATE FUNCTION game.lock_wallet(p_user uuid) RETURNS game.wallets
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  w game.wallets;
BEGIN
  INSERT INTO game.wallets (user_id) VALUES (p_user) ON CONFLICT DO NOTHING;
  SELECT * INTO STRICT w FROM game.wallets WHERE user_id = p_user FOR UPDATE;
  RETURN w;
END $$;

-- 결제 지급. 서버가 스토어에서 영수증을 검증한 뒤에만 부른다.
-- 같은 거래로 여러 번 불러도 한 번만 지급하고 같은 purchase id를 돌려준다.
-- 돈을 낸 유저에게는 정지·탈퇴 대기 중이어도 지급한다. 삭제가 끝난 계정만 거부한다.
CREATE FUNCTION game.grant_purchase(
  p_user uuid, p_store text, p_store_txn_id text, p_product text,
  p_currency text, p_price_micros bigint, p_is_test boolean, p_purchased_at timestamptz
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  prod catalog.products;
  existing game.purchases;
  new_id uuid;
BEGIN
  PERFORM 1 FROM game.users WHERE id = p_user AND status <> 'deleted' FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'user_not_found';
  END IF;
  -- 판매를 중단한 상품도 이미 결제됐다면 지급해야 하므로 is_active를 보지 않는다
  SELECT * INTO prod FROM catalog.products WHERE id = p_product;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'unknown_product';
  END IF;
  PERFORM game.lock_wallet(p_user);

  INSERT INTO game.purchases (user_id, store, store_txn_id, product_id, paid_gems, bonus_gems, currency, price_micros, is_test, purchased_at)
  VALUES (p_user, p_store, p_store_txn_id, p_product, prod.paid_gems, prod.bonus_gems, p_currency, p_price_micros, p_is_test, p_purchased_at)
  ON CONFLICT (store, store_txn_id) DO NOTHING RETURNING id INTO new_id;
  IF new_id IS NULL THEN
    SELECT * INTO STRICT existing FROM game.purchases WHERE store = p_store AND store_txn_id = p_store_txn_id;
    IF existing.user_id <> p_user OR existing.product_id <> p_product THEN
      RAISE EXCEPTION 'purchase_belongs_to_another';
    END IF;
    RETURN existing.id;
  END IF;

  INSERT INTO game.wallet_ledger (user_id, reason, paid_delta, free_delta, purchase_id)
  VALUES (p_user, 'purchase', prod.paid_gems, prod.bonus_gems, new_id);
  UPDATE game.wallets SET paid = paid + prod.paid_gems, free = free + prod.bonus_gems WHERE user_id = p_user;
  RETURN new_id;
END $$;

-- 스토어 환불 알림 처리 (애플 REFUND 알림, 구글 Voided Purchases). 여러 번 와도 한 번만 회수한다.
-- 이미 쓴 보너스는 유상 쪽에서 빼지 않는다. 회수하지 못한 유상 다이아만 음수로 남는다.
CREATE FUNCTION game.refund_purchase(p_store text, p_store_txn_id text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  buyer uuid;
  pur game.purchases;
  w game.wallets;
  free_back int;
BEGIN
  SELECT user_id INTO buyer FROM game.purchases WHERE store = p_store AND store_txn_id = p_store_txn_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'unknown_purchase';
  END IF;
  w := game.lock_wallet(buyer);
  UPDATE game.purchases SET refunded_at = now()
  WHERE store = p_store AND store_txn_id = p_store_txn_id AND refunded_at IS NULL RETURNING * INTO pur;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  free_back := least(w.free, pur.bonus_gems);
  INSERT INTO game.wallet_ledger (user_id, reason, paid_delta, free_delta, purchase_id)
  VALUES (buyer, 'refund', -pur.paid_gems, -free_back, pur.id);
  UPDATE game.wallets SET paid = paid - pur.paid_gems, free = free - free_back WHERE user_id = buyer;
  RETURN true;
END $$;

-- 보상·고객지원 지급 (무상). 같은 grant_key는 한 번만. 새로 지급했으면 true.
CREATE FUNCTION game.grant_free_gems(p_user uuid, p_reason text, p_grant_key text, p_amount int) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF p_amount <= 0 OR p_reason NOT IN ('reward', 'support') THEN
    RAISE EXCEPTION 'invalid_grant';
  END IF;
  PERFORM 1 FROM game.users WHERE id = p_user AND status = 'active' FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'user_not_active';
  END IF;
  PERFORM game.lock_wallet(p_user);
  INSERT INTO game.wallet_ledger (user_id, reason, paid_delta, free_delta, grant_key)
  VALUES (p_user, p_reason, 0, p_amount, p_grant_key) ON CONFLICT (user_id, grant_key) DO NOTHING;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  UPDATE game.wallets SET free = free + p_amount WHERE user_id = p_user;
  RETURN true;
END $$;

-- 다이아로 루트·선택지 열기. 이미 가진 것이면 돈을 쓰지 않고 false.
-- p_expected_price는 유저가 화면에서 본 가격. 그 사이 가격이 바뀌었으면 결제하지 않는다.
CREATE FUNCTION game.buy_unlock(p_user uuid, p_unlockable text, p_expected_price int) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  item catalog.unlockables;
  w game.wallets;
  from_free int;
BEGIN
  PERFORM 1 FROM game.users WHERE id = p_user AND status = 'active' FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'user_not_active';
  END IF;
  w := game.lock_wallet(p_user);
  IF EXISTS (SELECT 1 FROM game.user_unlocks WHERE user_id = p_user AND unlockable_id = p_unlockable) THEN
    RETURN false;
  END IF;
  SELECT * INTO item FROM catalog.unlockables WHERE id = p_unlockable AND is_active;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'unknown_unlockable';
  END IF;
  IF item.price_gems <> p_expected_price THEN
    RAISE EXCEPTION 'price_changed';
  END IF;
  IF w.paid + w.free < item.price_gems THEN
    RAISE EXCEPTION 'insufficient_gems';
  END IF;
  from_free := least(w.free, item.price_gems);
  INSERT INTO game.wallet_ledger (user_id, reason, paid_delta, free_delta, unlockable_id)
  VALUES (p_user, 'unlock', from_free - item.price_gems, -from_free, p_unlockable);
  UPDATE game.wallets SET paid = paid - (item.price_gems - from_free), free = free - from_free WHERE user_id = p_user;
  INSERT INTO game.user_unlocks (user_id, unlockable_id) VALUES (p_user, p_unlockable);
  RETURN true;
END $$;
