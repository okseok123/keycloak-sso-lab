// 서비스 A/B 공통 Express 부트스트랩: 세션, 보안 헤더, OIDC, 공통 페이지(대시보드/토큰 인스펙터/감사 로그)
import express from 'express';
import session from 'express-session';
import { createOidc } from './oidc.js';
import { createAudit } from './audit.js';
import { layout, esc, fmtTime, jwtParts, json } from './ui.js';

export function loadConfig() {
  const need = (k) => {
    if (!process.env[k]) throw new Error(`환경변수 ${k} 가 필요합니다`);
    return process.env[k];
  };
  return {
    port: Number(process.env.PORT || 3000),
    baseUrl: need('BASE_URL'),
    kcPublicUrl: need('KC_PUBLIC_URL'),
    kcInternalUrl: need('KC_INTERNAL_URL'),
    realm: need('KC_REALM'),
    clientId: need('OIDC_CLIENT_ID'),
    clientSecret: need('OIDC_CLIENT_SECRET'),
    sessionSecret: need('SESSION_SECRET'),
    dataDir: process.env.DATA_DIR || './data',
  };
}

export function createServiceApp({ svc, cfg }) {
  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; img-src 'self' data:; form-action 'self' " + cfg.kcPublicUrl,
      'Cache-Control': 'no-store',
    });
    next();
  });

  // 서명된(HMAC-SHA256) 세션 쿠키. 서비스마다 다른 쿠키 이름/호스트 → 서비스 간 쿠키 공유 없음
  cfg.cookieName = `${svc.code.toLowerCase()}.sid`;
  const store = new session.MemoryStore();
  app.use(session({
    name: cfg.cookieName,
    secret: cfg.sessionSecret,
    store,
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: 'lax', maxAge: 30 * 60 * 1000 },
  }));
  app.use(express.urlencoded({ extended: false, limit: '64kb' }));

  const audit = createAudit();
  const oidc = createOidc({ app, store, cfg, audit });
  const render = (req, title, body, active) => layout({ svc, title, user: req.session.user, body, active });

  app.locals.render = render;
  app.locals.audit = audit;
  app.locals.oidc = oidc;

  // ------------------------------------------------ 랜딩 (비로그인)
  app.get('/', (req, res) => {
    if (req.session.user) return res.redirect('/dashboard');
    res.send(render(req, '시작', `
      <section class="hero">
        <div class="badge">SERVICE ${svc.code}</div>
        <h1>${esc(svc.name)}</h1>
        <p class="lead">${esc(svc.tagline)}</p>
        <ul class="features">${svc.features.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>
        <div class="row">
          <a class="btn primary" href="/login" id="login-btn">Keycloak 계정으로 로그인</a>
          <a class="btn ghost" href="${esc(svc.otherUrl)}">서비스 ${esc(svc.otherCode)} (${esc(svc.otherName)}) 바로가기 →</a>
        </div>
        <p class="muted small">이 서비스는 자체 비밀번호를 저장하지 않습니다. 인증은 Keycloak(sso.localhost:8080, realm <code>sso-lab</code>)이 담당합니다.</p>
      </section>
      ${auditCard(audit)}
    `));
  });

  // ------------------------------------------------ 대시보드 (로그인 필요)
  app.get('/dashboard', oidc.requireAuth, (req, res) => {
    const a = req.session.auth;
    const c = a.idClaims;
    res.send(render(req, '대시보드', `
      <div class="grid2">
        <section class="card">
          <h2>로그인 사용자</h2>
          <table class="kv">
            <tr><th>사용자</th><td><b>${esc(req.session.user.name)}</b> (${esc(req.session.user.username)})</td></tr>
            <tr><th>이메일</th><td>${esc(req.session.user.email)}</td></tr>
            <tr><th>sub (사용자 ID)</th><td><code>${esc(c.sub)}</code></td></tr>
          </table>
        </section>
        <section class="card sso ${a.reusedSso ? 'reused' : 'fresh'}" id="sso-status">
          <h2>SSO 세션 상태</h2>
          <div class="sso-flag">${a.reusedSso
            ? '✅ SSO 로그인 — 비밀번호 입력 없이 기존 Keycloak 세션으로 인증됨'
            : '🔑 Keycloak 로그인 화면에서 직접 인증함'}</div>
          <table class="kv">
            <tr><th>Keycloak 세션 ID (sid)</th><td><code id="sid">${esc(c.sid)}</code></td></tr>
            <tr><th>최초 인증 시각 (auth_time)</th><td id="auth-time">${fmtTime(c.auth_time)}</td></tr>
            <tr><th>인증 방식 (acr)</th><td><code id="acr">${esc(c.acr)}</code> <span class="muted small">${c.acr === '0' ? 'SSO 쿠키로 인증' : c.acr === '1' ? '이번 요청에서 비밀번호 인증' : ''}</span></td></tr>
            <tr><th>이 서비스 토큰 발급 (iat)</th><td>${fmtTime(c.iat)}</td></tr>
            <tr><th>ID 토큰 대상 (aud)</th><td><code>${esc(c.aud)}</code></td></tr>
            <tr><th>발급자 (iss)</th><td><code>${esc(c.iss)}</code></td></tr>
          </table>
          <p class="muted small">서비스 A와 B의 <b>sid</b>·<b>auth_time</b>이 같다면 하나의 Keycloak 세션을 공유하는 SSO 상태입니다. acr 1 = 비밀번호 인증, 0 = SSO 쿠키 인증.</p>
        </section>
      </div>
      <section class="card">
        <h2>${esc(svc.name)} 기능</h2>
        <div class="tiles">${svc.tiles.map((t) => `<a class="tile" href="${t.href}"><b>${esc(t.title)}</b><span>${esc(t.desc)}</span></a>`).join('')}
          <a class="tile" href="/token"><b>토큰 인스펙터</b><span>ID/Access 토큰(JWT)과 RS256 서명 검증 결과 확인</span></a>
          <a class="tile other" href="${esc(svc.otherUrl)}/dashboard" id="go-other"><b>서비스 ${esc(svc.otherCode)} 로 이동 →</b><span>${esc(svc.otherName)} — 추가 로그인 없이 접속되는지 확인</span></a>
        </div>
      </section>
      ${auditCard(audit)}
    `, 'dashboard'));
  });

  // ------------------------------------------------ 토큰 인스펙터
  app.get('/token', oidc.requireAuth, (req, res) => {
    const a = req.session.auth;
    const p = jwtParts(a.idToken);
    res.send(render(req, '토큰 인스펙터', `
      <section class="card">
        <h2>ID 토큰 (JWT) 원문</h2>
        <p class="muted small">JWT = Base64URL(Header) . Base64URL(Payload) . Base64URL(Signature)</p>
        <div class="jwt"><span class="h">${esc(p[0])}</span>.<span class="p">${esc(p[1])}</span>.<span class="s">${esc(p[2])}</span></div>
      </section>
      <div class="grid2">
        <section class="card">
          <h2>검증 결과</h2>
          <ul class="checks">
            <li>✅ 서명 알고리즘 <b>${esc(a.idHeader.alg)}</b> (RSA-SHA256) — Keycloak JWKS 공개키(kid <code>${esc(String(a.idHeader.kid).slice(0, 12))}…</code>)로 검증 성공</li>
            <li>✅ iss = <code>${esc(a.idClaims.iss)}</code></li>
            <li>✅ aud = <code>${esc(a.idClaims.aud)}</code> (이 서비스의 client_id)</li>
            <li>✅ nonce 일치 (재전송 공격 방지)</li>
            <li>✅ state 일치 (CSRF 방지)</li>
            <li>✅ PKCE ${esc(a.pkce.method)} — code_challenge = BASE64URL(SHA-256(code_verifier))<br><code>${esc(a.pkce.challenge)}</code></li>
            <li>✅ 만료 시각 exp ${fmtTime(a.idClaims.exp)}</li>
          </ul>
        </section>
        <section class="card">
          <h2>Header</h2>
          <pre>${esc(json(a.idHeader))}</pre>
          <h2>Payload (Claims)</h2>
          <pre>${esc(json(a.idClaims))}</pre>
        </section>
      </div>
      <section class="card">
        <h2>Access Token Claims</h2>
        <pre>${esc(json(a.atClaims))}</pre>
      </section>
    `, 'token'));
  });

  // ------------------------------------------------ 로그아웃 완료 페이지
  app.get('/logged-out', (req, res) => {
    const local = req.query.scope === 'local';
    res.send(render(req, '로그아웃', `
      <section class="hero" id="logged-out">
        <div class="badge">${local ? 'LOCAL LOGOUT' : 'GLOBAL LOGOUT'}</div>
        <h1>로그아웃되었습니다</h1>
        <p class="lead">${local
          ? `${esc(svc.name)}의 세션만 삭제했습니다. Keycloak SSO 세션은 살아 있으므로 다시 접속하면 비밀번호 없이 자동 로그인됩니다.`
          : 'Keycloak SSO 세션이 종료되었습니다. 같은 세션을 쓰던 다른 서비스에도 백채널 로그아웃이 전달되어, 다시 접근하면 로그인이 필요합니다.'}</p>
        <div class="row">
          <a class="btn primary" href="/dashboard">다시 접속하기</a>
          <a class="btn ghost" href="${esc(svc.otherUrl)}/dashboard">서비스 ${esc(svc.otherCode)} 접속 확인 →</a>
        </div>
      </section>
      ${auditCard(audit)}
    `));
  });

  app.get('/healthz', (req, res) => res.json({ ok: true, service: svc.name }));

  return app;
}

export function finalize(app, svc) {
  const render = app.locals.render;
  app.use((req, res) => res.status(404).send(render(req, '404', `<section class="card"><h2>페이지를 찾을 수 없습니다</h2><a class="btn" href="/">홈으로</a></section>`)));
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    console.error(`[${svc.code}]`, err);
    res.status(err.status || 500).send(render(req, '오류', `<section class="card error"><h2>오류</h2><p>${esc(err.message)}</p><a class="btn" href="/">홈으로</a></section>`));
  });
}

function auditCard(audit) {
  const rows = audit.list();
  return `<section class="card" id="audit">
    <h2>인증 이벤트 로그 <span class="muted small">(실습 확인용, 최근 ${rows.length}건)</span></h2>
    ${rows.length ? `<table class="log"><thead><tr><th>시각</th><th>이벤트</th><th>사용자</th><th>내용</th></tr></thead><tbody>
      ${rows.map((r) => `<tr class="ev-${esc(r.type)}"><td>${esc(r.time)}</td><td><span class="ev">${esc(r.type)}</span></td><td>${esc(r.user)}</td><td>${esc(r.detail)}</td></tr>`).join('')}
    </tbody></table>` : '<p class="muted">아직 이벤트가 없습니다.</p>'}
  </section>`;
}
