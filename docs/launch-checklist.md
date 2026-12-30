# 출시 체크리스트

2026-12-30에 공개 자료로 확인한 내용입니다. 법률 자문이 아니며, "확인 필요" 항목은 원문이나 전문가 확인을 거치세요.

## 콘텐츠

- [ ] `npm run check` 통과, 결말 12종을 실제 휴대폰에서 끝까지 플레이
- [ ] 6.2에서 추가한 대사 녹음 (`npm run story:csv`로 대사표 생성)
- [ ] 전체 플레이 교정, 저사양 기기 확인
- [ ] 그림 32장, 한국어 인공지능 음성 275개, 글꼴의 약관이 게임 판매와 광고 사용을 허용하는지 확인하고 근거 보관
- [ ] 게임 이름의 상표 검색 (특허청 키프리스)

## 등급분류 (한국)

- [ ] 목표 등급과 신청 경로 결정. 구글플레이·앱스토어·원스토어·갤럭시스토어는 자체등급분류 사업자라 스토어 등록 과정에서 등급을 받을 수 있습니다. ([게임메카](https://www.gamemeca.com/view.php?gid=1385723))
- [ ] 직접 신청한다면 창구 확인. **2026-11-02부터 모바일 게임 등급분류는 게임위가 아니라 콘텐츠등급분류위원회(GCRB)** 가 맡습니다. ([아이뉴스24](https://inews24.com/view/2020277), [디지털데일리](https://www.ddaily.co.kr/page/view/2025103115000279592))
- [ ] 스팀·웹으로도 낸다면 해당 경로를 따로 확인 (확인 필요)

## 결제와 환불

- [ ] 애플·구글 상품 id를 `content/products.yaml`과 똑같이 등록
- [ ] 구글: 서버에서 `purchases.productsv2`로 검증, 3일 안에 확인 처리, 환불은 Voided Purchases API ([구매 처리 문서](https://developer.android.com/google/play/billing/lifecycle/one-time), [보안 문서](https://developer.android.com/google/play/billing/billing_best_practices))
- [ ] 애플: 서버 알림 V2의 `REFUND` 처리. `CONSUMPTION_REQUEST`에는 유저가 동의한 경우에만 12시간 안에 응답 ([WWDC25](https://developer.apple.com/videos/play/wwdc2025/249/), [WWDC21](https://developer.apple.com/videos/play/wwdc2021/10175/)). 동의는 `consents.kind = 'consumption_data'`에 저장합니다.
- [ ] 약관에 유상·무상 다이아 구분, 사용 순서(무상 먼저), 청약철회와 미성년자 결제 취소 규정 명시 (법무 확인 필요)
- [ ] 통신판매업 신고와 사업자 정보 표시 (확인 필요)

## 계정과 개인정보

- [ ] 앱 안에서 탈퇴를 시작할 수 있어야 함 ([애플 5.1.1(v)](https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion))
- [ ] 구글은 앱 내 탈퇴와 **웹 탈퇴 페이지** 둘 다 필요하고, 주소를 데이터 보안 양식에 등록 ([Play Console 도움말](https://support.google.com/googleplay/android-developer/answer/13327111?hl=en))
- [ ] 보호자 동의 기준 확정. `game.policies.guardian_consent_under_age`는 가장 엄격한 18로 두었습니다.
  - 14세 미만: 개인정보 처리에 법정대리인 동의 필요 (개인정보보호법). 2026-12-24에 동의 범위를 넓히는 [개선 방안](https://eiec.kdi.re.kr/policy/materialView.do?num=292026)이 발표되어 법 개정을 지켜봐야 합니다.
  - 16세 미만: 인터넷게임 가입 시 친권자 동의 ([생활법령정보, 청소년 보호법 제24조](https://www.easylaw.go.kr/CSA/template/hwp/csm/2858/2-1-3-1/parsed/content.view.html))
  - 18세 미만: 게임산업법상 청소년 회원가입 동의 규정과 예외 대상 (확인 필요)
- [ ] 개인정보처리방침에 보존 기간 명시. 결제·계약 기록 5년, 소비자 불만·분쟁 기록 3년 ([전자상거래법 시행령 제6조 해설](https://thecheck.co.kr/online-store-transaction-record-retention/))
- [ ] 보존 기간이 지난 결제·문의 기록을 지우는 작업 추가 (아직 없음. 첫 만료는 출시 3년 뒤)
- [ ] 본인확인·보호자 동의 업체 선정

## 게임산업법

- [ ] 2026-10-01 국회를 통과한 [개정안](https://www.lawtimes.co.kr/news/articleViewAmp.html?idxno=227672)의 이용자 보호·불만 처리 의무 확인 (공포 6개월 뒤 시행, 시행일 확인 필요)
- [ ] 확률형 요소를 넣게 되면 확률 표시 의무 검토 (현재 설계에는 없음)

## 운영

- [ ] 운영 DB 자동 백업과 **복구 연습**
- [ ] `purge_deleted_users` 매일 실행, 실패 알림
- [ ] 결제 원장과 잔액 비교 점검, 스토어 정산과 대조
- [ ] 강제 업데이트·점검 화면 동작 확인 (`client_versions`)
- [ ] 비공개 테스트 → 일부 국가 또는 단계적 출시 → 정식 출시
