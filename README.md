# 점심 뭐 먹지

내 메뉴에서 무작위로 뽑거나, 내 위치 또는 지정한 장소 주변 식당을 골라주는 웹 페이지입니다. Claude API로 상황에 맞는 추천도 받을 수 있습니다.

## 필요한 것

- Node.js
- 카카오디벨로퍼스 **JavaScript 키** (주변 식당 검색)
- Claude Console **API 키** (AI 추천)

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
```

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

### Vercel

1. 저장소를 가져오고 프레임워크는 **Other**를 선택합니다.
2. 환경 변수 `ANTHROPIC_API_KEY`를 등록합니다. 나중에 넣었다면 다시 배포합니다.
3. 방화벽에 호출 제한 규칙을 추가합니다: `/api/recommend`, IP당 60초에 10회.
4. Claude Console에서 월 지출 한도를 설정합니다.

3번과 4번이 없으면 누구나 요청을 반복해 API 비용을 발생시킬 수 있습니다.

Anthropic API 키는 코드, `config.js`, 커밋에 넣지 않습니다.

## 개인정보

AI 추천을 누르면 적은 상황 설명과 후보 식당의 이름, 업종, 거리가 Claude API로 전송됩니다. 좌표와 주소는 보내지 않습니다.
