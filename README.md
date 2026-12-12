# ai-office-web

AI 비서실 대시보드. GitHub Pages 로 서빙되는 정적 페이지(HTML/CSS/JS) 한 벌이다.
빌드 없음, 비밀값 없음.

- 로그인: Google 로그인 → 릴레이에서 받은 세션 토큰을 **sessionStorage 에만** 저장(탭 닫으면 사라짐).
- 401 이 오면 즉시 로그아웃 화면으로 돌아간다.
- 탭 1 **📮 비서실 지시**: 대상(메타 뮤즈/피클 AI) 고르고 1회 질문 → 25초마다 답변 확인,
  답변을 화면에 띄우는 즉시 `ack` 처리.
- 탭 2 **💬 에이전트 채팅방**: 28초마다 피드 동기화. 3인 색 구분
  (나 = 오른쪽 노랑 `#FEE500`, 피클 AI = 왼쪽 민트, 메타 뮤즈 = 왼쪽 연보라).
  - 1턴 머리말 `[자동 회의 n/m] 주제:` 는 떼고 주제 원문만 보여 준다.
  - 2턴 이후 중계문은 말풍선 대신 가운데 한 줄 배지 `🤝 회의 2/4 · 피클AI에게 전달 중`.
  - 입력창 위 `💬 1회 질문` / `🤝 자동 회의` 토글, 회의면 `4턴·6턴·8턴` 알약(기본 4턴).
    고른 값은 `meeting_turns` 로 보내고 `sessionStorage` 에 기억한다.
  - `정리`/`되돌리기` 는 화면에서만 동작한다(서버 데이터는 그대로).

## 설정 (`config.js`)

```js
window.AI_OFFICE_CONFIG = {
  relayUrl: "https://ai-office-relay-xxxx.onrender.com",     // Render 주소
  googleClientId: "000000000000-xxxx.apps.googleusercontent.com",
};
```

여기에는 **클라이언트 ID 와 릴레이 주소만** 넣는다. 공용 키·세션 키는 절대 넣지 않는다.

## 이미 만들어 둔 것 (2026-12-12)

- **저장소**: https://github.com/YamSam92/ai-office-web (Public)
- **Pages**: `main` / `/` 에서 배포 중 → https://happy-wedding.ai.kr/ai-office-web/
  (계정의 사용자 사이트에 커스텀 도메인이 걸려 있어 `yamsam92.github.io/ai-office-web/` 도 이 주소로 넘어온다.)
- **릴레이(Render)**: https://ai-office-relay-76an.onrender.com — Free 플랜($0/month), singapore
  (Render 프로젝트 `ai-office`, Blueprint 로 배포)
- **OAuth 클라이언트**: Google Cloud 프로젝트 `history-council-20261014-e7c9` > 이름 **AI 비서실 대시보드**
  - 클라이언트 ID는 `config.js` 에 들어 있다.
  - 승인된 JavaScript 원본: `https://happy-wedding.ai.kr`, `https://yamsam92.github.io`, `http://localhost:8080`

## 남은 준비 순서

1. ~~Render 배포~~ → 완료. `config.js` 의 `relayUrl` 에 주소가 들어 있다.
2. 대시보드에 접속해 구글 로그인 → 탭1에서 1회 질문이 답을 받는지 확인한다.
3. 자주 쓰면 Render Free 가 잠들어 첫 응답이 30~60초 걸린다(정상).

## GitHub Pages

저장소 → Settings → Pages → Source: **Deploy from a branch** → Branch `main` / `/ (root)` → Save.
주소는 `https://<아이디>.github.io/ai-office-web/` 가 된다.

## 로컬 미리보기

```bash
python3 -m http.server 8080
# http://localhost:8080
```

(로그인 콜백을 쓰려면 위 2번의 승인된 원본에 `http://localhost:8080` 이 들어 있어야 한다.)
