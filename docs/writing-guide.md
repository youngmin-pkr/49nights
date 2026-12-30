# 대본 작성법

한 밤이 파일 하나입니다. `content/episodes/<루트>/<루트>-<밤 두 자리>.yaml` (예: `episodes/yunjae/yunjae-15.yaml`)

```yaml
id: yunjae-15          # 파일 이름과 같게
night: 15
route: yunjae          # 공통 루트는 common
title: 옅어지는 이름
status: draft          # 완성하면 final
scenes:
  - id: opening
    bg: bg_post_office_hall
    bgm: bgm_post_office
    steps:
      - narr: 지문입니다.
      - think: 주인공의 속마음입니다.
      - who: yunjae
        face: soft
        say: 캐릭터의 대사입니다.
      - sfx: sfx_door_bell
      - cg: cg_yunjae_umbrella      # 보여주면서 갤러리에 등록
      - choice: first_choice
        options:
          - id: stay
            text: 남는다
            effects: { affinity: { yunjae: 5 }, setFlags: [took_pen] }
          - id: go
            text: 나간다
            goto: outside           # 다른 장면으로. 없으면 다음 줄로
      - { goto: secret, when: { flags: [took_pen] } }   # 조건부 이동
    next: END                       # 다음 장면 id 또는 END
```

첫 번째 장면부터 시작합니다. 위 예시는 `outside`, `secret` 장면도 있어야 검사를 통과합니다.

## 알아두면 좋은 것

- **주인공 이름**은 `{name}`. 받침에 따라 바뀌는 조사는 `{name|은는}`처럼 씁니다. 쓸 수 있는 것: `은는` `이가` `을를` `과와` `아야` `으로` `이라고` `이에요`
- 대사가 `{`나 따옴표로 시작하거나, 안에 콜론+띄어쓰기(`: `)나 띄어쓰기+`#`가 있으면 전체를 `"큰따옴표"`로 감쌉니다.
- 대사는 모바일 대사창 3줄 기준 90자까지입니다.
- 새 플래그는 `game.yaml`, 새 배경·음악은 `assets.yaml`, 새 CG는 `cgs.yaml`에 먼저 적습니다.
- 조건(`when`)에는 `affinityMin`, `affinityMax`, `flags`, `notFlags`를 쓸 수 있고, 적은 것을 모두 만족해야 합니다.
- 유료 선택지는 옵션에 `unlock: <unlockables.yaml의 id>`를 붙입니다.

쓰고 나면 `npm run content:check`로 검사하고 `npm run play`로 읽어보세요.

## 출시 뒤 주의

- 이미 공개한 id(캐릭터, CG, 엔딩, 상품, 플래그)는 바꾸지 마세요. 유저 기록과 연결되어 있습니다.
- 공개한 대본을 고치면 그 밤을 읽던 유저는 그 밤 처음부터 다시 시작합니다. 호감도는 중복해서 쌓이지 않습니다.
- `assets.yaml`에서 `final`로 바꾼 에셋은 `license`에 출처와 상업적 이용 근거를 적습니다.
