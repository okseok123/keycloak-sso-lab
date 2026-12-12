# Keycloak SSO 실습 — CryptoVault & SignDesk

Keycloak을 인증 서버(IdP)로 두고 두 개의 웹 서비스에 **SSO(Single Sign-On)** 를 적용한 뒤, 실제 브라우저 자동화로 동작을 검증한 프로젝트입니다.

| 구성 요소 | 주소 | 설명 |
|---|---|---|
| Keycloak 26.4 | http://sso.localhost:8080 | realm `sso-lab`, OIDC IdP |
| 서비스 A · CryptoVault | http://app-a.localhost:3001 | AES-256-GCM 으로 암호화되어 저장되는 메모 금고 |
| 서비스 B · SignDesk | http://app-b.localhost:3002 | Ed25519 전자서명으로 문서 위변조를 검증하는 서비스 |

`*.localhost` 는 브라우저가 자동으로 127.0.0.1 로 해석하므로 hosts 파일 수정이 필요 없습니다. 세 서버의 호스트명이 모두 다르기 때문에 **서비스끼리 쿠키를 공유하지 않으며, SSO 는 오직 Keycloak 세션으로만 성립**합니다.

![서비스 A 로그인 후 서비스 B 에 비밀번호 없이 SSO 로 접속된 화면](capture/output/shots/10_b_dashboard_sso.png)

## 빠른 실행

```bash
docker compose up -d --build
```

- 서비스 A: http://app-a.localhost:3001 → `Keycloak 계정으로 로그인`
- 테스트 계정: `alice / Alice!2345`, `bob / Bob!23456`
- Keycloak 관리 콘솔: http://sso.localhost:8080/admin (`admin / admin`)

> 저장소에 들어 있는 client secret, 마스터 키, 테스트 비밀번호는 **로컬 실습 전용 값**입니다. 실제 환경에서는 반드시 교체하세요.

## SSO 동작 흐름

1. 브라우저가 서비스 A `/dashboard` 접근 → 로컬 세션 없음 → `/login`
2. 서비스 A 가 `state`, `nonce`, PKCE `code_challenge(S256)` 를 만들어 Keycloak `/auth` 로 리다이렉트
3. 사용자가 Keycloak 로그인 화면에서 인증 → Keycloak 이 자기 도메인에 SSO 세션 쿠키(`KEYCLOAK_IDENTITY`) 발급 → `code` 와 함께 A `/callback` 으로 리다이렉트
4. 서비스 A 가 **백채널**로 `code + code_verifier + client_secret` 을 보내 토큰 교환 → ID 토큰의 RS256 서명(JWKS), `iss`, `aud`, `nonce` 검증
5. 브라우저가 서비스 B 접근 → B 도 Keycloak `/auth` 로 리다이렉트
6. Keycloak 이 `KEYCLOAK_IDENTITY` 쿠키로 기존 세션을 확인 → **로그인 화면 없이** 바로 `code` 발급
7. 서비스 B 가 토큰 교환 → 같은 `sid`, 같은 `auth_time`, `acr=0`(SSO 쿠키 인증) 의 토큰으로 로그인 완료

**로그아웃**: A 에서 SSO 로그아웃 → Keycloak RP-Initiated Logout (`id_token_hint`) → Keycloak 세션 종료 → 서비스 B 의 `/backchannel-logout` 으로 서명된 `logout_token` 전송 → B 가 검증 후 같은 `sid` 의 로컬 세션 파기 → 이후 B 접근 시 로그인 화면.

## 적용한 암호학 기술

| 기술 | 위치 | 목적 |
|---|---|---|
| AES-256-GCM (AEAD) | A: 메모 본문 암호화 / B: 서명 개인키 래핑 | 기밀성 + 무결성 |
| HKDF-SHA256 | A: 사용자별 데이터 키 파생 (salt, sub 바인딩) | 사용자 간 키 분리 |
| Ed25519 | B: 문서 서명·검증 | 작성자 인증, 무결성, 부인 방지 |
| SHA-256 | B: 문서·공개키 지문, PKCE S256 | 변경 탐지 |
| RS256 JWT 검증 | A·B: ID/Access/logout 토큰 (Keycloak JWKS) | 토큰 위조 방지 |
| PKCE · state · nonce | A·B: OIDC 로그인 | 코드 탈취·CSRF·재전송 방지 |
| HMAC-SHA256 | A·B: 세션 쿠키 서명 | 쿠키 위조 방지 |

모두 Node.js 표준 `crypto` 모듈과 `jose`(JWT/JWKS 검증)만으로 구현했습니다.

## 자동 검증 + 캡처 재현

```bash
bash scripts/capture.sh --fresh   # 스택 초기화 → Playwright(Chromium) 로 전체 시나리오 실행
```

- 결과: `capture/output/results.json` (21개 검증 항목), `capture/output/shots/*.png` (실행 화면)
- 시나리오: A 로그인 → 암호화 기능 → B SSO 접속 → 전자서명 → Keycloak 관리 콘솔 → 로컬 로그아웃 → SSO 로그아웃 → 백채널 로그아웃 확인 → 새 브라우저 세션 테스트

## 디렉토리 구조

```
docker-compose.yml          Keycloak + 서비스 A/B
keycloak/realm-sso-lab.json realm · 클라이언트 · 사용자 (기동 시 자동 import)
services/
  shared/oidc.js            OIDC 인증(로그인/콜백/로그아웃/백채널 로그아웃) 공통 모듈
  shared/app.js             세션 · 보안 헤더 · 대시보드 · 토큰 인스펙터
  service-a/                CryptoVault (vault-crypto.js: AES-GCM + HKDF)
  service-b/                SignDesk (sign-crypto.js: Ed25519 + 키 래핑)
capture/capture.mjs         Playwright 검증 · 캡처 스크립트
presentation/               발표자료(PPTX)와 생성 스크립트
video/                      발표 영상 녹화(record.mjs) · 합성(compose.mjs)
scripts/                    smoke.sh · capture.sh · build-deck.sh · make-video.sh
```

## 발표자료

[`presentation/Keycloak_SSO_실습_발표자료.pptx`](presentation/Keycloak_SSO_실습_발표자료.pptx) — 캡처와 검증 결과로 자동 생성 (`presentation/build-deck.js`, `scripts/build-deck.sh`).
표지의 과목명·이름·학번은 저장소에 넣지 않고 `COURSE_NAME` · `AUTHOR_NAME` · `STUDENT_ID`, 마지막 장의 영상 링크는 `YOUTUBE_URL` 환경변수로 넘겨 빌드합니다.

## 발표 영상

```bash
bash scripts/make-video.sh --fresh   # 스택 초기화 → 브라우저 시연 녹화 → 슬라이드·자막 합성
```

- 가상 디스플레이(Xvfb)에 실제 Chromium 창을 띄워 시나리오를 시연하고 ffmpeg 로 녹화합니다. 마우스는 xdotool 로 실제 포인터를 움직입니다.
- 앞뒤에 발표자료 슬라이드(`presentation/qa/deck.pdf`, `scripts/build-deck.sh` 로 생성)를 붙이고 한글 자막을 입힙니다.
- 결과: `video/output/Keycloak_SSO_발표영상.mp4` (1080p, 자막 포함), `video/output/Keycloak_SSO_발표영상.srt` (YouTube 자막 업로드용). 음성은 없습니다.
