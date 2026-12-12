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

## 준비 순서

1. Google Cloud Console → **API 및 서비스 → 사용자 인증 정보 → OAuth 클라이언트 ID 만들기(웹 애플리케이션)**
2. **승인된 JavaScript 원본**에 대시보드 주소를 넣는다.
   - `https://<깃허브아이디>.github.io`
   - 로컬 확인용: `http://localhost:8080`
3. 만든 클라이언트 ID를 `config.js` 와 Render 의 `GOOGLE_CLIENT_ID` 양쪽에 넣는다.
4. Render 에 릴레이를 배포하고 그 주소를 `config.js` 의 `relayUrl` 에 넣는다.
5. Render 의 `ALLOWED_ORIGINS` 에 이 대시보드 주소(`https://<아이디>.github.io`)를 넣는다.

## GitHub Pages

저장소 → Settings → Pages → Source: **Deploy from a branch** → Branch `main` / `/ (root)` → Save.
주소는 `https://<아이디>.github.io/ai-office-web/` 가 된다.

## 로컬 미리보기

```bash
python3 -m http.server 8080
# http://localhost:8080
```

(로그인 콜백을 쓰려면 위 2번의 승인된 원본에 `http://localhost:8080` 이 들어 있어야 한다.)
