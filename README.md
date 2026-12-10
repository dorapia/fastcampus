# 점심 뭐 먹지

내 메뉴에서 무작위로 뽑거나, 내 위치 또는 지정한 장소 주변 식당을 골라주는 웹 페이지입니다. Claude API로 상황에 맞는 추천도 받을 수 있습니다.

- 랜덤·AI 추천 개수를 1·3·5곳 중에서 고릅니다.
- 상황을 적고 **목록 보기**를 누르면 AI가 그 조건에 맞는 곳만 골라 목록으로 보여줍니다.
- 결과를 링크로 공유하면 받은 사람들이 가게마다 👍 투표할 수 있습니다(7일 보관).
- 가게마다 네이버 블로그 후기 3개를 검색 결과 그대로 보여줍니다. 별점은 카카오맵 링크에서 확인합니다.

## 필요한 것

- Node.js
- 카카오디벨로퍼스 **JavaScript 키** (주변 식당 검색)
- Claude Console **API 키** (AI 추천)
- NAVER API HUB **Client ID / Client Secret** (블로그 후기, 선택)
- Upstash Redis (공유 링크 투표, 선택)

## 로컬에서 실행

```bash
npm install
```

```bash
node scripts/serve.mjs
```

브라우저에서 http://localhost:4173 을 엽니다.

로컬에서 AI 추천을 쓰려면 프로젝트 폴더의 `.env` 파일에 키를 넣고 서버를 다시 시작합니다.

```
ANTHROPIC_API_KEY=발급받은_키
NAVER_CLIENT_ID=API_HUB_Client_ID
NAVER_CLIENT_SECRET=API_HUB_Client_Secret
```

로컬에서는 Redis 설정이 없으면 투표를 메모리에 저장합니다(서버를 끄면 사라짐).

`.env`는 git에 올라가지 않습니다. 배포한 주소에서는 `.env`를 쓰지 않으므로 Vercel 환경 변수를 따로 등록해야 합니다.

## 테스트

```bash
npm test
```

## 설정

### 카카오

1. 카카오디벨로퍼스에서 앱을 만들고 카카오맵 사용 설정을 켭니다.
2. JavaScript SDK 도메인에 `http://localhost:4173`과 배포 주소를 등록합니다.
3. `config.js`의 `KAKAO_JS_KEY`에 JavaScript 키를 넣습니다.

JavaScript 키는 브라우저에 공개되는 키라서 도메인 제한이 필요합니다. REST API 키와 어드민 키는 넣지 않습니다.

### 네이버 블로그 후기 (NAVER API HUB)

1. 네이버 클라우드 플랫폼 콘솔에서 NAVER API HUB 이용을 신청하고 Application을 등록합니다.
2. 발급된 Client ID와 Client Secret을 `NAVER_CLIENT_ID`, `NAVER_CLIENT_SECRET` 환경 변수에 넣습니다.

예전 NAVER Developers(openapi.naver.com) 키는 쓸 수 없습니다. 검색 API는 하루 25,000회까지 호출할 수 있고, 같은 가게의 결과는 Vercel 캐시에서 하루 동안 재사용합니다. 약관상 검색 결과는 그대로 보여주기만 하고 AI 요약·학습에 쓰지 않습니다.

### 투표 저장소 (Upstash Redis)

1. Vercel 프로젝트 → Storage(Marketplace)에서 **Upstash Redis**를 만들고 이 프로젝트에 연결합니다.
2. `KV_REST_API_URL`, `KV_REST_API_TOKEN` 환경 변수가 자동으로 들어갑니다. 다시 배포합니다.

설정하지 않으면 공유 링크는 결과만 담고 투표는 할 수 없습니다. 투표는 7일 뒤 자동으로 지워집니다. 로그인이 없어서 브라우저마다 한 표이며, 마음먹으면 여러 번 투표할 수 있습니다.

### Vercel

1. 저장소를 가져오고 프레임워크는 **Other**를 선택합니다.
2. 환경 변수 `ANTHROPIC_API_KEY`(필수), `NAVER_CLIENT_ID`·`NAVER_CLIENT_SECRET`(선택)을 등록합니다. 나중에 넣었다면 다시 배포합니다.
3. 방화벽에 호출 제한 규칙을 추가합니다: `/api/recommend` IP당 60초에 10회, `/api/polls` IP당 60초에 60회, `/api/reviews` IP당 60초에 30회.
4. Claude Console에서 월 지출 한도를 설정합니다.

3번과 4번이 없으면 누구나 요청을 반복해 API 비용을 발생시킬 수 있습니다.

Anthropic API 키는 코드, `config.js`, 커밋에 넣지 않습니다.

## 개인정보

AI 추천이나 조건 목록을 누르면 적은 상황 설명과 후보 식당의 이름, 업종, 거리가 Claude API로 전송됩니다. 좌표와 주소는 보내지 않습니다.

블로그 후기를 누르면 가게 이름과 동 이름(예: 여의도동)이 네이버 검색으로 전송됩니다.

공유하면 담긴 가게의 이름·업종·거리·주소·추천 이유가 투표 저장소(또는 링크 주소 안)에 저장됩니다. 내 좌표는 저장하지 않습니다. 투표에는 브라우저마다 만든 임의의 번호만 저장합니다.
