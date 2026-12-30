-- API 서버가 쓰는 역할. 재화·결제·해금은 읽기만 되고, 바꾸려면 위의 함수를 거쳐야 한다.
-- 실제 로그인 계정은 운영 환경에서 만들어 GRANT nights49_api TO <계정> 으로 연결한다.
DO $$ BEGIN
  CREATE ROLE nights49_api NOLOGIN;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA game FROM PUBLIC;

GRANT USAGE ON SCHEMA catalog, game TO nights49_api;
GRANT SELECT ON ALL TABLES IN SCHEMA catalog, game TO nights49_api;
GRANT INSERT (birth_date, locale) ON game.users TO nights49_api;
GRANT UPDATE (birth_date, locale) ON game.users TO nights49_api;
GRANT INSERT ON game.identities, game.consents, game.guardian_consents, game.support_tickets, game.events TO nights49_api;
GRANT UPDATE (user_id) ON game.identities TO nights49_api;
GRANT DELETE ON game.identities, game.saves TO nights49_api;
GRANT UPDATE (store_finished_at) ON game.purchases TO nights49_api;
GRANT EXECUTE ON FUNCTION
  game.activate_user, game.write_save, game.grant_purchase, game.refund_purchase, game.grant_free_gems,
  game.buy_unlock, game.request_deletion, game.cancel_deletion
TO nights49_api;
