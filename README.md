# 마흔아홉 밤

> “너는 나를 잊고도, 다시 나를 사랑할 수 있을까?”

여성향 연애 시뮬레이션 게임. 스물다섯 번째 생일에 49일의 시한을 받은 주인공이 저승사자 네 명 중 한 명과 사랑에 빠지는 이야기입니다. 무진 · 이안 · 서율 · 하람, 결말 12종.

## 구성

| 위치 | 내용 |
| --- | --- |
| `story/` | 인물별 3~9화 대본. [대본 작성법](docs/writing-guide.md) |
| `content/` | 인물, 결말, 앨범, 점수 규칙, 상품 (YAML) |
| `src/story/` | 대본을 읽어 검사하고 게임 HTML에 넣는 코드 |
| `db/migrations/` | PostgreSQL 구조: 계정, 세이브, 결제, 재화, 운영. [설명](docs/database.md) |
| `docs/` | [출시 체크리스트](docs/launch-checklist.md) |

**저장소에 없는 것:** 그림과 음성이 들어 있는 원본 게임 `Nights61.html`. 1·2·10화, 두 번째 생, 메시지와 통화의 글도 아직 이 파일 안에만 있습니다. API 서버와 앱 마켓용 앱은 아직 없습니다.

## 시작하기

Node.js 22.18 이상이 필요합니다.

```bash
npm install
npm run game:build -- Nights61.html
```

지금 대본이 들어간 `build/Nights62.html`이 만들어집니다. 브라우저로 열면 플레이할 수 있습니다.

| 명령 | 하는 일 |
| --- | --- |
| `npm run content:check` | 대본과 데이터 검사, 인물별 분량 표시 |
| `npm run story:csv` | 녹음·교정·번역용 대사표 `build/script.csv` 생성 |
| `npm run check` | 타입 검사 + 데이터 검사 + 테스트 |

데이터베이스 (Docker 필요):

```bash
docker compose up -d
cp .env.example .env
npm run db:migrate
npm run db:seed
```

`DATABASE_URL=... npm run test:db`는 임시 DB를 만들어 결제·저장·탈퇴를 검사합니다.
