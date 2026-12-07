# 게임레이더

스팀·에픽·PS 스토어 연말 세일 일정, 지금 할인 중인 게임, 12월 신작, 기대작을 소개하는 정적 사이트입니다.
서버 없이 GitHub Pages나 Netlify에 그대로 올리면 동작합니다.

## 폴더 구성

| 파일 | 역할 |
| --- | --- |
| `index.html` | 사이트 본체. `data/` 폴더의 JSON을 읽어 화면을 그립니다. |
| `data/games.json` | 세일 일정, 할인 목록, 신작, 기대작, 추천 이유. **내용을 고칠 땐 이 파일만 수정하면 됩니다.** |
| `data/steam.json` | Steam 공식 API에서 받은 이미지 주소, 한국 가격, 게임 정보(장르·개발사·한국어 지원 등), 사용자 평가, 한국어 리뷰 발췌, 스크린샷 주소. 스크립트가 자동으로 만듭니다. |
| `scripts/fetch-steam.mjs` | Steam 공식 스토어 API(appdetails)를 호출해 `data/steam.json`을 갱신합니다. |
| `.github/workflows/update-steam.yml` | GitHub Actions로 매일 아침 `steam.json`을 자동 갱신합니다. |

## 이미지를 불러오는 방식

- 이미지 파일을 내려받아 저장하거나 재배포하지 않습니다.
- `data/games.json`의 각 게임에 Steam 앱 ID(`appid`)가 들어 있고, 페이지는 Steam 공식 CDN의 대표 이미지(header)를 **방문자 브라우저에서 직접** 불러옵니다.
- `fetch-steam.mjs`를 실행하면 Steam 공식 API가 알려 주는 정확한 이미지 주소와 한국 현재가가 `steam.json`에 저장되고, 페이지가 이를 우선 사용합니다.
- 실행 전에도 Steam CDN의 표준 주소로 먼저 시도하므로 대부분 이미지가 바로 보입니다.
- Steam에 없는 게임(GTA 6, 그란 투리스모 7, 갓 오브 워 라우페이 등 콘솔 독점작)과 이미지를 못 불러온 경우에는 직접 그린 일러스트로 대신 표시합니다.
- 모든 이미지에 'Steam' 출처 표시와 Steam 스토어 링크가 붙고, 푸터에 권리 고지가 있습니다.

> Steam 스토어 API는 브라우저에서 직접 호출할 수 없어서(CORS 차단) 빌드 스크립트에서 호출합니다. 이미지 자체는 `<img>`로 불러오므로 브라우저에서 바로 표시됩니다.

## 게임 정보·사용자 평가

- 게임 정보와 스크린샷 주소: `store.steampowered.com/api/appdetails`
- 사용자 평가와 한국어 리뷰: `api.steampowered.com/IUserReviewsService/GetAppReviews/v1/` (키 불필요)
  - 예전 `store.steampowered.com/appreviews/<appid>?json=1`은 2026년 10월 22일에 폐지되어 이 API로 바꿨습니다.
- 평가 요약은 모든 언어 기준, 리뷰 발췌는 '도움이 됨' 순 한국어 리뷰 최대 3개(앞 220자)이며 작성자 정보는 저장하지 않습니다.
- Steam에서 팔지 않는 게임은 상세 창에 "Steam에서 판매하지 않는 게임"이라고 표시합니다.

## 로컬에서 미리 보기

`index.html`을 더블클릭해 열면 브라우저 보안 정책 때문에 JSON을 못 읽습니다. 폴더에서 간단한 서버를 띄워 주세요.

```bash
# Node.js가 있다면
npx serve .
# 또는 Python
python3 -m http.server 8000
```

그다음 브라우저에서 표시된 주소(예: http://localhost:8000)로 접속합니다.

## Steam 정보 갱신 (선택)

```bash
node scripts/fetch-steam.mjs   # Node.js 18 이상
```

게임 수만큼 Steam API를 1.6초 간격으로 호출하고 `data/steam.json`을 덮어씁니다. 실패한 게임은 이전 값을 유지합니다.

## 배포

### GitHub Pages
1. 이 폴더 내용을 새 GitHub 저장소에 올립니다.
2. 저장소 **Settings → Pages**에서 Source를 `Deploy from a branch`, 브랜치를 `main` / `(root)`로 선택합니다.
3. 몇 분 뒤 `https://<아이디>.github.io/<저장소>/`에서 열립니다.
4. 자동 갱신을 쓰려면 **Settings → Actions → General → Workflow permissions**를 `Read and write`로 바꿔 주세요. 매일 한국 시간 오전 6시쯤 `steam.json`이 갱신됩니다. **Actions** 탭에서 `Steam 정보 갱신`을 수동으로 실행할 수도 있어요.

### Netlify
1. [app.netlify.com/drop](https://app.netlify.com/drop)에 이 폴더를 끌어다 놓으면 바로 배포됩니다.
2. Steam 정보 갱신은 로컬에서 스크립트를 돌린 뒤 다시 올리거나, GitHub 저장소를 연결해 위 워크플로를 쓰면 됩니다.

## 내용 수정하기

`data/games.json`에서 고칩니다.

- **할인 추가**: `deals` 배열에 항목 추가. `appid`는 Steam 스토어 주소 `store.steampowered.com/app/<숫자>/`의 숫자이며, Steam에 없으면 `null`.
- **날짜**: 세일·할인 종료 시각은 UTC 기준 ISO 형식(`2026-12-22T07:59:00Z`)입니다. 한국 시간은 9시간 더하면 됩니다.
- **그림 대체용 일러스트**: `m`(또는 `mo`)은 그림 모티프 이름, `c`는 [하늘 위, 하늘 아래, 사물] 색 3개입니다.
  모티프: `skyline tunnel pyramid mountain screen castle meteor moon planet mansion road ring diamond tower stairs gift keyhole gears wall blob cross shelf blade hills desert army`
- 시간이 지난 할인은 자동으로 숨겨집니다.

## 참고

- 데이터 기준일: 2026년 12월 7일. 가격(USD)은 미국 스토어 기준이며 한국 가격과 다를 수 있습니다.
- 이 사이트는 Valve, Epic Games, Sony Interactive Entertainment와 무관한 개인 정보 사이트입니다.
