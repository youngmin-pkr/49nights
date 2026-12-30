# 데이터베이스 (PostgreSQL 16)

- `catalog` 스키마: `content/`에서 자동으로 채우는 게임 데이터. 직접 고치지 않습니다.
- `game` 스키마: 유저 데이터와 운영 데이터.

```mermaid
erDiagram
  users ||--o{ identities : "로그인 수단"
  users ||--o{ consents : "동의 이력"
  users ||--o| guardian_consents : "보호자 동의"
  users ||--o{ saves : "세이브 슬롯"
  users ||--o{ user_cgs : "CG 수집"
  users ||--o{ user_endings : "엔딩 수집"
  users ||--o| wallets : "잔액"
  users ||--o{ purchases : "스토어 결제"
  users ||--o{ user_unlocks : "루트·선택지 해금"
  users ||--o{ wallet_ledger : "재화 기록"
  users ||--o{ support_tickets : "문의"
  users ||--o{ events : "분석 이벤트"
  purchases ||--o{ wallet_ledger : "지급·환불"
```

그 밖에 `policies`(운영 정책 값), `notices`(공지), `client_versions`(강제 업데이트·점검)가 있습니다.

## 함수로만 바꾸는 것

API 서버 역할(`nights49_api`)은 잔액·결제·해금 테이블을 직접 수정할 수 없습니다. 서버 코드에 실수가 있어도 아래 규칙은 지켜집니다.

| 함수 | 규칙 |
| --- | --- |
| `activate_user` | 필수 약관과 보호자 동의가 있어야 가입 완료 |
| `write_save` | 다른 기기가 먼저 저장했으면 덮어쓰지 않고 `save_conflict` |
| `grant_purchase` | 같은 영수증은 한 번만 지급 |
| `refund_purchase` | 한 번만 회수. 이미 쓴 유상 다이아는 음수 잔액으로 남음 |
| `grant_free_gems` | 같은 `grant_key`의 보상은 한 번만 |
| `buy_unlock` | 무상부터 사용, 중복 구매 방지, 화면에서 본 가격과 다르면 중단 |
| `request_deletion` / `cancel_deletion` | 탈퇴 신청과 철회 |
| `purge_deleted_users` | 유예가 끝난 계정 정리. API가 아닌 별도 작업 계정으로 매일 실행 |

## API 서버를 만들 때 지킬 것

1. 영수증은 반드시 서버가 스토어에 확인한 뒤 `grant_purchase`를 부릅니다. 클라이언트가 보낸 금액이나 상품명을 믿지 않습니다.
2. 결제에 `users.store_account_token`을 넣고(애플 `appAccountToken`, 구글 `obfuscatedAccountId`), 확인할 때 같은 유저인지 비교합니다.
3. 구글은 구매를 3일 안에 확인(acknowledge·consume)하지 않으면 자동 환불됩니다. 지급 → 확인 → `store_finished_at` 기록 순서로 하고, 비어 있는 행은 주기적으로 재시도합니다.
4. 샌드박스 영수증을 운영 환경에서 지급할지 정합니다. `is_test`로 구분해 매출 집계에서 뺍니다.
5. 모든 조회와 함수 호출의 유저 id는 로그인 토큰에서 꺼냅니다. 요청 본문의 id를 쓰지 않습니다.
6. 새 콘텐츠는 `db:seed`를 먼저 하고 클라이언트를 배포합니다. 등록되지 않은 콘텐츠 버전으로는 저장할 수 없습니다.

세이브 내용 자체(호감도 등)는 클라이언트가 계산한 값이라 조작할 수 있습니다. 혼자 하는 게임이라 허용했고, 돈과 관련된 해금만 서버가 지킵니다. 유료 대본도 `content.json`에 들어 있으므로, 유출이 걱정되면 구매 후 내려받도록 나눠야 합니다.

## 구조를 바꿀 때

적용한 파일은 고치지 말고 `0006_이름.sql`처럼 새 파일을 추가합니다. 새 함수에는 `REVOKE ALL ... FROM PUBLIC`과 필요한 `GRANT`를 함께 적습니다. 빠뜨리면 테스트가 잡습니다.
