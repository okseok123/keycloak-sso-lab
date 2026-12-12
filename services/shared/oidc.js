// =====================================================================
// OIDC(OpenID Connect) 인증 모듈 - 서비스 A/B 공통
//
// Keycloak 과 Authorization Code Flow + PKCE(S256) 로 연동한다.
//  1) /login        : state, nonce, PKCE code_verifier 생성 후 Keycloak 인가 엔드포인트로 리다이렉트
//  2) /callback     : 인가 코드를 토큰으로 교환(백채널) → ID 토큰 RS256 서명/iss/aud/nonce 검증
//  3) /logout       : 로컬 세션 삭제 + (전역) Keycloak RP-Initiated Logout
//  4) /backchannel-logout : Keycloak 이 보내는 logout_token(JWT)을 검증하고 해당 SSO 세션(sid)의 로컬 세션 파기
//
// 외부 OIDC 라이브러리 없이 jose(JWT/JWKS 검증)만 사용해 흐름을 그대로 드러내도록 구현했다.
// =====================================================================
import crypto from 'node:crypto';
import express from 'express';
import { createRemoteJWKSet, jwtVerify } from 'jose';

const b64url = (buf) => Buffer.from(buf).toString('base64url');
const BACKCHANNEL_EVENT = 'http://schemas.openid.net/event/backchannel-logout';

export function createOidc({ app, store, cfg, audit }) {
  // 브라우저가 접근하는 공개 주소(issuer)와 컨테이너 내부 주소를 분리한다.
  const issuer = `${cfg.kcPublicUrl}/realms/${cfg.realm}`;
  const publicEp = `${issuer}/protocol/openid-connect`;
  const internalEp = `${cfg.kcInternalUrl}/realms/${cfg.realm}/protocol/openid-connect`;
  const jwks = createRemoteJWKSet(new URL(`${internalEp}/certs`)); // Keycloak 공개키 집합(JWKS)
  const redirectUri = `${cfg.baseUrl}/callback`;

  // Keycloak SSO 세션 ID(sid) → 이 서비스의 로컬 세션 ID 목록 (백채널 로그아웃용 색인)
  const sidIndex = new Map();
  const indexSid = (sid, sessionId) => {
    if (!sid) return;
    if (!sidIndex.has(sid)) sidIndex.set(sid, new Set());
    sidIndex.get(sid).add(sessionId);
  };

  const safeReturnTo = (v) => (typeof v === 'string' && v.startsWith('/') && !v.startsWith('//') ? v : '/dashboard');

  // ---------------------------------------------------------------- 1) 로그인 시작
  app.get('/login', (req, res, next) => {
    const state = b64url(crypto.randomBytes(16));          // CSRF 방지
    const nonce = b64url(crypto.randomBytes(16));          // ID 토큰 재전송(replay) 방지
    const verifier = b64url(crypto.randomBytes(32));       // PKCE code_verifier (256bit 난수)
    const challenge = b64url(crypto.createHash('sha256').update(verifier).digest()); // S256

    req.session.oidc = { state, nonce, verifier, challenge, startedAt: Date.now(), returnTo: safeReturnTo(req.query.returnTo) };

    const url = new URL(`${publicEp}/auth`);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('client_id', cfg.clientId);
    url.searchParams.set('redirect_uri', redirectUri);
    url.searchParams.set('scope', 'openid profile email');
    url.searchParams.set('state', state);
    url.searchParams.set('nonce', nonce);
    url.searchParams.set('code_challenge', challenge);
    url.searchParams.set('code_challenge_method', 'S256');
    if (req.query.prompt === 'login') url.searchParams.set('prompt', 'login');

    req.session.save((err) => (err ? next(err) : res.redirect(url.toString())));
  });

  // ---------------------------------------------------------------- 2) 콜백 (코드 → 토큰)
  app.get('/callback', async (req, res, next) => {
    try {
      const { code, state, error, error_description: errorDescription } = req.query;
      const pending = req.session.oidc;
      if (error) throw httpError(401, `Keycloak 오류: ${error} ${errorDescription || ''}`);
      if (!pending || !state || state !== pending.state) throw httpError(400, 'state 불일치 - CSRF 공격이거나 만료된 로그인 요청입니다.');

      // 백채널(서버↔Keycloak)로 토큰 교환. client_secret_basic + PKCE code_verifier
      const basic = Buffer.from(`${encodeURIComponent(cfg.clientId)}:${encodeURIComponent(cfg.clientSecret)}`).toString('base64');
      const tokenRes = await fetch(`${internalEp}/token`, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded', authorization: `Basic ${basic}` },
        body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirectUri, code_verifier: pending.verifier }),
      });
      const tokens = await tokenRes.json();
      if (!tokenRes.ok) throw httpError(401, `토큰 교환 실패: ${tokens.error} ${tokens.error_description || ''}`);

      // ID 토큰 검증: RS256 서명(JWKS), iss, aud, exp, nonce
      const { payload: idClaims, protectedHeader: idHeader } = await jwtVerify(tokens.id_token, jwks, {
        issuer, audience: cfg.clientId, clockTolerance: 5,
      });
      if (idClaims.nonce !== pending.nonce) throw httpError(401, 'nonce 불일치 - ID 토큰 재전송 공격 의심');
      // 액세스 토큰도 같은 키로 서명 검증
      const { payload: atClaims, protectedHeader: atHeader } = await jwtVerify(tokens.access_token, jwks, { issuer, clockTolerance: 5 });

      // SSO 재사용 판정
      //  - Keycloak 의 acr 클레임: "1" = 이번 요청에서 자격증명(비밀번호)으로 인증, "0" = 기존 SSO 쿠키로 인증
      //  - acr 이 없으면 auth_time(최초 인증 시각)이 로그인 시작 이전인지로 보조 판정
      const reusedSso = idClaims.acr === '0' ? true
        : idClaims.acr === '1' ? false
          : typeof idClaims.auth_time === 'number' && idClaims.auth_time * 1000 < pending.startedAt - 1000;
      const returnTo = pending.returnTo;
      const pkce = { method: 'S256', challenge: pending.challenge, verifierLength: pending.verifier.length };

      // 세션 고정(session fixation) 공격 방지를 위해 로그인 성공 시 세션 ID 재발급
      req.session.regenerate((err) => {
        if (err) return next(err);
        req.session.user = {
          sub: idClaims.sub,
          username: idClaims.preferred_username,
          name: idClaims.name,
          email: idClaims.email,
        };
        req.session.auth = {
          idToken: tokens.id_token,
          accessToken: tokens.access_token,
          idHeader, idClaims, atHeader, atClaims,
          sid: idClaims.sid,
          reusedSso,
          loginAt: Date.now(),
          pkce,
        };
        indexSid(idClaims.sid, req.sessionID);
        audit.add(reusedSso ? 'SSO_LOGIN' : 'LOGIN', idClaims.preferred_username,
          reusedSso ? `비밀번호 입력 없이 기존 Keycloak 세션으로 로그인 (sid ${short(idClaims.sid)})`
                    : `Keycloak 로그인 화면에서 인증 완료 (sid ${short(idClaims.sid)})`);
        req.session.save((e) => (e ? next(e) : res.redirect(returnTo)));
      });
    } catch (e) {
      next(e);
    }
  });

  // ---------------------------------------------------------------- 3) 로그아웃
  // scope=local  : 이 서비스의 세션만 삭제 (Keycloak SSO 세션은 유지 → 재접속 시 자동 로그인)
  // scope=global : Keycloak 세션까지 종료 (RP-Initiated Logout → 다른 서비스는 백채널 로그아웃 수신)
  app.post('/logout', express.urlencoded({ extended: false }), (req, res, next) => {
    const scope = req.body.scope === 'local' ? 'local' : 'global';
    const idToken = req.session.auth?.idToken;
    const username = req.session.user?.username;
    const sid = req.session.auth?.sid;
    req.session.destroy((err) => {
      if (err) return next(err);
      res.clearCookie(cfg.cookieName);
      if (scope === 'local') {
        audit.add('LOCAL_LOGOUT', username, `이 서비스의 세션만 삭제 (Keycloak 세션 sid ${short(sid)} 유지)`);
        return res.redirect('/logged-out?scope=local');
      }
      audit.add('LOGOUT', username, `Keycloak 전역 로그아웃 요청 (sid ${short(sid)})`);
      const url = new URL(`${publicEp}/logout`);
      if (idToken) url.searchParams.set('id_token_hint', idToken);
      url.searchParams.set('client_id', cfg.clientId);
      url.searchParams.set('post_logout_redirect_uri', `${cfg.baseUrl}/logged-out`);
      res.redirect(url.toString());
    });
  });

  // ---------------------------------------------------------------- 4) 백채널 로그아웃 (Keycloak → 서비스)
  app.post('/backchannel-logout', express.urlencoded({ extended: false }), async (req, res) => {
    try {
      const token = req.body.logout_token;
      if (!token) throw new Error('logout_token 없음');
      const { payload } = await jwtVerify(token, jwks, { issuer, audience: cfg.clientId, clockTolerance: 5 });
      if (!payload.events || !(BACKCHANNEL_EVENT in payload.events)) throw new Error('backchannel-logout 이벤트 아님');
      if ('nonce' in payload) throw new Error('logout_token 에 nonce 가 있으면 안 됨');

      const ids = [...(sidIndex.get(payload.sid) || [])];
      await Promise.all(ids.map((id) => new Promise((r) => store.destroy(id, () => r()))));
      sidIndex.delete(payload.sid);
      audit.add('BACKCHANNEL_LOGOUT', payload.sub ? `sub ${short(payload.sub)}` : '-',
        `Keycloak logout_token 수신 · RS256 검증 성공 · 로컬 세션 ${ids.length}개 파기 (sid ${short(payload.sid)})`);
      res.set('Cache-Control', 'no-store').sendStatus(200);
    } catch (e) {
      audit.add('BACKCHANNEL_REJECTED', '-', e.message);
      res.status(400).send('invalid logout_token');
    }
  });

  const requireAuth = (req, res, next) => {
    if (req.session.user) return next();
    res.redirect(`/login?returnTo=${encodeURIComponent(req.originalUrl)}`);
  };

  return { requireAuth, issuer, endpoints: { auth: `${publicEp}/auth`, token: `${internalEp}/token`, jwks: `${internalEp}/certs`, logout: `${publicEp}/logout` } };
}

export function httpError(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}

export const short = (v) => (v ? `${String(v).slice(0, 8)}…` : '-');
