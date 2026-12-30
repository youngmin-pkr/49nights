# 49번째 밤 (49nights)

여성향 연애 시뮬레이션 게임. 삶과 죽음 사이의 우체국에서 49번의 밤을 보내는 이야기입니다.

> 세계관·캐릭터·대본·가격은 구조를 확인하려고 넣은 **초안**입니다. `content/` 파일만 고치면 바뀝니다.

## 구성

| 위치 | 내용 |
| --- | --- |
| `content/` | 게임 데이터 원본: 캐릭터, 대본, 엔딩, CG, 에셋, 상품 (YAML) |
| `src/content/` | 데이터 형식 정의와 검사 |
| `src/engine/` | 스토리 진행 엔진. 화면·서버와 분리된 순수 함수 |
| `db/migrations/` | PostgreSQL 구조: 유저, 세이브, 결제, 재화, 운영 |
| `docs/` | [기획](docs/game-design.md) · [대본 작성법](docs/writing-guide.md) · [데이터베이스](docs/database.md) · [출시 체크리스트](docs/launch-checklist.md) |

아직 없는 것: 게임 화면(클라이언트), API 서버, 그림과 소리 파일.

## 시작하기

Node.js 22.18 이상이 필요합니다.

```bash
npm install
npm run play            # 터미널에서 대본 플레이
npm run content:check   # 대본·데이터 검사
npm run check           # 타입 검사 + 데이터 검사 + 테스트
```

데이터베이스 (Docker 필요):

```bash
docker compose up -d
cp .env.example .env
npm run db:migrate
npm run db:seed
```

| 명령 | 하는 일 |
| --- | --- |
| `npm run content:build` | 클라이언트용 `build/content.json`과 번역·녹음용 `build/script.ko.csv` 생성 |
| `npm run content:release-check` | 출시 가능 여부 검사. 빠진 대본, 임시 에셋, 볼 수 없는 엔딩이 있으면 실패 |
| `DATABASE_URL=... npm run test:db` | 임시 DB를 만들어 결제·저장·탈퇴 검사 |
