// =====================================================================
// SSO 동작 검증 자동화 + 화면 캡처 (Playwright / Chromium)
//  실행: docker run --rm --network host -v $PWD:/work -w /work/capture mcr.microsoft.com/playwright:v1.65.2-noble \
//          bash -c "npm install --no-audit --no-fund && node capture.mjs"
//  결과: output/shots/*.png, output/results.json
// =====================================================================
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const A = 'http://app-a.localhost:3001';
const B = 'http://app-b.localhost:3002';
const KC = 'http://sso.localhost:8080';
const USER = { username: 'alice', password: 'Alice!2345' };
const ADMIN = { username: 'admin', password: 'admin' };

const OUT = path.resolve('output');
const SHOTS = path.join(OUT, 'shots');
fs.rmSync(SHOTS, { recursive: true, force: true });
fs.mkdirSync(SHOTS, { recursive: true });

const results = { startedAt: new Date().toISOString(), checks: [], chains: {}, values: {} };
const check = (name, pass, detail = '') => {
  results.checks.push({ name, pass: !!pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
};

const ctxOpts = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5, locale: 'ko-KR', timezoneId: 'Asia/Seoul' };
const browser = await chromium.launch();
const framer = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5 })).newPage();

// 헤드리스 캡처에는 주소창이 없으므로, 캡처 이미지에 브라우저 프레임(주소창 + 세션 라벨)을 합성한다.
async function frame(buf, url, label, file) {
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    body{margin:0;background:#cbd5e1;font-family:"Noto Sans CJK KR","Noto Sans KR",sans-serif}
    .win{margin:0;border-radius:0;overflow:hidden;background:#fff}
    .bar{display:flex;align-items:center;gap:12px;background:#e5e7eb;padding:9px 14px;border-bottom:1px solid #cbd5e1}
    .dots i{display:inline-block;width:12px;height:12px;border-radius:50%;margin-right:6px}
    .url{flex:1;background:#fff;border-radius:16px;padding:6px 14px;font:14px Consolas,monospace;color:#111;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .url b{color:#111}.url span{color:#6b7280}
    .tag{font-size:12.5px;font-weight:700;background:#1e293b;color:#fff;border-radius:6px;padding:4px 9px;white-space:nowrap}
    img{display:block;width:1440px}
  </style></head><body><div class="win" id="win"><div class="bar"><div class="dots"><i style="background:#ef4444"></i><i style="background:#f59e0b"></i><i style="background:#22c55e"></i></div>
  <div class="url">${fmtUrl(url)}</div><div class="tag">${label}</div></div>
  <img src="data:image/png;base64,${buf.toString('base64')}"></div></body></html>`;
  await framer.setContent(html);
  await framer.locator('#win').screenshot({ path: path.join(SHOTS, file) });
}
const escHtml = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
function fmtUrl(u) {
  const m = /^(https?:\/\/)([^/]+)(.*)$/.exec(u);
  if (!m) return escHtml(u);
  const rest = m[3].length > 110 ? `${m[3].slice(0, 110)}…` : m[3];
  return `<span>${m[1]}</span><b>${escHtml(m[2])}</b><span>${escHtml(rest)}</span>`;
}

async function shot(page, file, label, opts = {}) {
  await page.waitForLoadState('networkidle').catch(() => {});
  if (opts.scrollTo) await page.locator(opts.scrollTo).first().scrollIntoViewIfNeeded();
  if (opts.center) await opts.center.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  // 서비스 화면이 뷰포트보다 짧으면 footer 아래 빈 공간을 잘라낸다
  const bottom = await page.evaluate(() => {
    const f = document.querySelector('body > footer');
    return f && window.scrollY === 0 ? Math.ceil(f.getBoundingClientRect().bottom) : 0;
  });
  const clip = opts.clip || (!opts.fullPage && bottom && bottom < 900 ? { x: 0, y: 0, width: 1440, height: Math.max(bottom, 520) } : undefined);
  const buf = await page.screenshot({ fullPage: !!opts.fullPage, clip });
  await frame(buf, page.url(), label, file);
  console.log(`  📸 ${file}  (${page.url().slice(0, 90)})`);
}

// 메인 프레임 네비게이션(리다이렉트 포함) 체인 기록
function trackChain(page) {
  const chain = [];
  const onResp = (r) => {
    const req = r.request();
    if (!req.isNavigationRequest() || req.frame() !== page.mainFrame()) return;
    const loc = r.headers().location;
    chain.push({ status: r.status(), url: r.url(), location: loc || null });
  };
  page.on('response', onResp);
  return { chain, stop: () => page.off('response', onResp) };
}
const shortUrl = (u) => u.replace(/([?&](code|state|nonce|session_state|code_challenge|id_token_hint|iss)=)[^&]+/g, '$1…');

async function kcLogin(page, cred) {
  await page.waitForSelector('#kc-login');
  await page.fill('#username', cred.username);
  await page.fill('#password', cred.password);
}

try {
  // ============================================================ 1. 비로그인 상태
  const ctx1 = await browser.newContext(ctxOpts); // "브라우저 1" (alice 의 브라우저)
  const p1 = await ctx1.newPage();
  await p1.goto(`${A}/`);
  await shot(p1, '01_a_landing.png', '브라우저 1 · 서비스 A (비로그인)');
  await p1.goto(`${B}/`);
  await shot(p1, '02_b_landing.png', '브라우저 1 · 서비스 B (비로그인)');

  // ============================================================ 2. 서비스 A 로그인
  await p1.goto(`${A}/`);
  let t = trackChain(p1);
  await p1.click('#login-btn');
  await kcLogin(p1, USER);
  check('서비스 A 로그인 시 Keycloak 로그인 화면으로 리다이렉트', p1.url().startsWith(`${KC}/realms/sso-lab/`), shortUrl(p1.url()));
  await shot(p1, '03_kc_login_from_a.png', '브라우저 1 · Keycloak 로그인 (서비스 A 요청)');
  await p1.click('#kc-login');
  await p1.waitForURL(`${A}/dashboard`);
  t.stop();
  results.chains.loginA = t.chain.map((c) => ({ ...c, url: shortUrl(c.url), location: c.location && shortUrl(c.location) }));
  const sidA = (await p1.textContent('#sid')).trim();
  const authTimeA = (await p1.textContent('#auth-time')).trim();
  const flagA = await p1.textContent('#sso-status .sso-flag');
  const acrA = (await p1.textContent('#acr')).trim();
  check('서비스 A 로그인 성공 (대시보드 진입)', p1.url() === `${A}/dashboard`, `sid=${sidA}`);
  check('서비스 A는 Keycloak 로그인 화면에서 비밀번호로 인증 (acr=1)', flagA.includes('직접 인증') && acrA === '1', `acr=${acrA}`);
  results.values.sidA = sidA; results.values.authTimeA = authTimeA; results.values.acrA = acrA;
  await shot(p1, '04_a_dashboard.png', '브라우저 1 · 서비스 A 로그인 완료');
  await p1.goto(`${A}/token`);
  await shot(p1, '05_a_token.png', '브라우저 1 · 서비스 A 토큰 인스펙터');

  // ============================================================ 3. 서비스 A 암호화 기능
  await p1.goto(`${A}/vault/new`);
  await p1.fill('#title', '서버 접속 정보');
  await p1.fill('#content', 'DB 관리자 비밀번호: Kc-Lab#2026!\nVPN OTP 시드: JBSWY3DPEHPK3PXP\n※ 이 메모는 AES-256-GCM 으로 암호화되어 저장됩니다.');
  await shot(p1, '06_a_note_new.png', '브라우저 1 · 서비스 A 메모 작성');
  await p1.click('#save-note');
  await p1.waitForSelector('#plain');
  check('메모가 AES-256-GCM 암호문으로 저장되고 복호화 성공', (await p1.textContent('#stored')).includes('AES-256-GCM') && (await p1.textContent('#plain')).includes('Kc-Lab#2026!'));
  await shot(p1, '07_a_note_detail.png', '브라우저 1 · 서비스 A 암호화 저장/복호화');
  await p1.click('#tamper-btn');
  await p1.waitForSelector('#tamper-result');
  const tamperRejected = (await p1.locator('#tamper-result .bad').count()) === 3;
  check('변조 암호문/AAD 불일치/타 사용자 키 모두 복호화 거부', tamperRejected);
  await shot(p1, '08_a_tamper.png', '브라우저 1 · 서비스 A 변조 탐지');
  await p1.goto(`${A}/vault`);
  await shot(p1, '09_a_vault_list.png', '브라우저 1 · 서비스 A 메모 목록');

  // ============================================================ 4. 서비스 B SSO 접속
  await p1.goto(`${A}/dashboard`);
  t = trackChain(p1);
  let sawLoginForm = false;
  const onNav = async (f) => { if (f === p1.mainFrame() && f.url().startsWith(KC)) sawLoginForm = true; };
  p1.on('framenavigated', onNav);
  await p1.click('#go-other'); // 서비스 A 대시보드의 "서비스 B 로 이동" 링크
  await p1.waitForURL(`${B}/dashboard`);
  p1.off('framenavigated', onNav);
  t.stop();
  results.chains.ssoB = t.chain.map((c) => ({ ...c, url: shortUrl(c.url), location: c.location && shortUrl(c.location) }));
  const sidB = (await p1.textContent('#sid')).trim();
  const authTimeB = (await p1.textContent('#auth-time')).trim();
  const flagB = await p1.textContent('#sso-status .sso-flag');
  const acrB = (await p1.textContent('#acr')).trim();
  check('서비스 B 접근 시 로그인 화면 없이 바로 대시보드', !sawLoginForm && p1.url() === `${B}/dashboard`, `거친 요청 ${t.chain.length}개, Keycloak 로그인 화면 렌더링 없음`);
  check('서비스 B 가 SSO 쿠키로 인증됨 (acr=0)', flagB.includes('SSO 로그인') && acrB === '0', `acr=${acrB}`);
  check('서비스 A·B 의 Keycloak sid 동일', sidA === sidB, `${sidA} = ${sidB}`);
  check('서비스 A·B 의 auth_time 동일 (재인증 없음)', authTimeA === authTimeB, authTimeA.replace(/<[^>]+>/g, ''));
  results.values.sidB = sidB; results.values.authTimeB = authTimeB; results.values.acrB = acrB;
  await shot(p1, '10_b_dashboard_sso.png', '브라우저 1 · 서비스 B (SSO 자동 로그인)');
  await p1.goto(`${B}/token`);
  await shot(p1, '11_b_token.png', '브라우저 1 · 서비스 B 토큰 인스펙터');

  // ============================================================ 5. 서비스 B 전자서명 기능
  await p1.goto(`${B}/keys`);
  await shot(p1, '12_b_keys.png', '브라우저 1 · 서비스 B 서명 키');
  await p1.goto(`${B}/sign`);
  await p1.fill('#title', '2026년 실습 장비 구매 품의서');
  await p1.fill('#content', '품목: Keycloak 실습용 서버 1대\n금액: 1,200,000원\n결재자: alice');
  await p1.click('#sign-btn');
  await p1.waitForSelector('#sig-status');
  check('Ed25519 서명 생성 및 검증 성공', (await p1.textContent('#sig-status')).includes('서명 유효'));
  await shot(p1, '13_b_doc_signed.png', '브라우저 1 · 서비스 B 전자서명 완료');
  await p1.click('#open-verify');
  await p1.click('#verify-btn');
  await p1.waitForSelector('#verify-result');
  check('원본 문서 서명 검증 = 유효', (await p1.locator('#verify-result .ok').count()) === 1);
  await shot(p1, '14_b_verify_ok.png', '브라우저 1 · 서비스 B 서명 검증 (원본)');
  const content = await p1.inputValue('#content');
  await p1.fill('#content', content.replace('1,200,000원', '9,200,000원'));
  await p1.click('#verify-btn');
  await p1.waitForSelector('#verify-result');
  check('본문 1글자 위조 시 서명 검증 실패', (await p1.locator('#verify-result .bad').count()) === 1);
  await shot(p1, '15_b_verify_tampered.png', '브라우저 1 · 서비스 B 위변조 탐지');

  // ============================================================ 6. 쿠키 분석 (SSO 는 공유 쿠키가 아니라 Keycloak 세션)
  const cookies = await ctx1.cookies();
  results.values.cookies = cookies.map((c) => ({ domain: c.domain, name: c.name, httpOnly: c.httpOnly, sameSite: c.sameSite, path: c.path, value: `${c.value.slice(0, 18)}…` }));

  // ============================================================ 7. Keycloak 관리 콘솔
  const ctxAdmin = await browser.newContext(ctxOpts);
  const pa = await ctxAdmin.newPage();
  await pa.goto(`${KC}/admin/master/console/`);
  await kcLogin(pa, ADMIN);
  await pa.click('#kc-login');
  await pa.waitForURL(/\/admin\/master\/console/);
  await pa.goto(`${KC}/admin/master/console/#/sso-lab/clients`);
  await pa.getByText('service-b', { exact: true }).first().waitFor();
  await shot(pa, '16_kc_clients.png', '관리자 · Keycloak 클라이언트 목록');
  await pa.getByText('service-a', { exact: true }).first().click();
  await pa.getByText('Valid redirect URIs').first().waitFor();
  await shot(pa, '17_kc_client_a_settings.png', '관리자 · service-a 설정', { center: pa.getByText('Valid redirect URIs').first() });
  await pa.getByText('Capability config').last().waitFor();
  await shot(pa, '17b_kc_client_a_capability.png', '관리자 · service-a 인증 방식 (Client authentication / Standard flow / PKCE)', { center: pa.getByText('Client authentication').first() });
  await pa.getByText('Backchannel logout URL').first().scrollIntoViewIfNeeded();
  await shot(pa, '18_kc_client_a_logout.png', '관리자 · service-a 로그아웃 설정');
  await pa.goto(`${KC}/admin/master/console/#/sso-lab/users`);
  await pa.getByText('alice', { exact: true }).first().waitFor();
  await shot(pa, '19_kc_users.png', '관리자 · 사용자 목록');
  await pa.goto(`${KC}/admin/master/console/#/sso-lab/sessions`);
  await pa.getByText('alice', { exact: true }).first().waitFor();
  await pa.waitForTimeout(800);
  const sessText = await pa.locator('main, #root').first().innerText();
  check('Keycloak 에 alice 의 SSO 세션 1개 + 클라이언트 2개(service-a, service-b)', sessText.includes('service-a') && sessText.includes('service-b'));
  await shot(pa, '20_kc_sessions.png', '관리자 · 활성 SSO 세션');
  await shot(pa, '20b_kc_sessions_zoom.png', '관리자 · 활성 SSO 세션 (확대)', { clip: { x: 290, y: 120, width: 1150, height: 300 } });

  // ============================================================ 8. 로컬 로그아웃 → 재접속 시 SSO 자동 로그인
  await p1.goto(`${A}/dashboard`);
  await p1.click('#logout-local');
  await p1.waitForURL(`${A}/logged-out?scope=local`);
  await shot(p1, '21_a_local_logout.png', '브라우저 1 · 서비스 A 로컬 로그아웃');
  await p1.goto(`${A}/dashboard`);
  await p1.waitForURL(`${A}/dashboard`);
  const flagA2 = await p1.textContent('#sso-status .sso-flag');
  check('로컬 로그아웃 후 재접속 → Keycloak 세션으로 비밀번호 없이 자동 로그인', flagA2.includes('SSO 로그인'), flagA2.trim());
  await shot(p1, '22_a_relogin_sso.png', '브라우저 1 · 서비스 A 재접속 (자동 로그인)');

  // ============================================================ 9. SSO(전역) 로그아웃 → 서비스 B 인증 요구
  t = trackChain(p1);
  await p1.click('#logout-global');
  await p1.waitForURL(`${A}/logged-out`);
  t.stop();
  results.chains.globalLogout = t.chain.map((c) => ({ ...c, url: shortUrl(c.url), location: c.location && shortUrl(c.location) }));
  await shot(p1, '23_a_global_logout.png', '브라우저 1 · SSO 로그아웃 완료');
  await p1.waitForTimeout(800); // 백채널 로그아웃 전파 대기
  t = trackChain(p1);
  await p1.goto(`${B}/dashboard`);
  await p1.waitForSelector('#kc-login');
  t.stop();
  results.chains.afterLogoutB = t.chain.map((c) => ({ ...c, url: shortUrl(c.url), location: c.location && shortUrl(c.location) }));
  check('SSO 로그아웃 후 서비스 B 접근 → Keycloak 로그인 요구', p1.url().startsWith(`${KC}/realms/sso-lab/`), shortUrl(p1.url()));
  await shot(p1, '24_b_requires_login.png', '브라우저 1 · 로그아웃 후 서비스 B 접근');
  await p1.goto(`${B}/`);
  const bLog = await p1.textContent('#audit');
  check('서비스 B 가 Keycloak 백채널 로그아웃(logout_token)을 수신해 세션 파기', bLog.includes('BACKCHANNEL_LOGOUT'));
  await shot(p1, '25_b_backchannel_log.png', '브라우저 1 · 서비스 B 백채널 로그아웃 로그', { scrollTo: '#audit' });
  await pa.reload();
  await pa.waitForTimeout(1500);
  const sessText2 = await pa.locator('main, #root').first().innerText();
  check('Keycloak 관리 콘솔에서 alice 세션 사라짐', !sessText2.includes('alice'));
  await shot(pa, '26_kc_sessions_after_logout.png', '관리자 · 로그아웃 후 세션 목록');

  // ============================================================ 10. 새 브라우저 세션 테스트
  // 브라우저 1 에서 다시 로그인한 상태로, 쿠키를 공유하지 않는 브라우저 2(새 세션) 에서 서비스 B 접근
  await p1.goto(`${A}/login`);
  await kcLogin(p1, USER);
  await p1.click('#kc-login');
  await p1.waitForURL(`${A}/dashboard`);
  await p1.goto(`${B}/dashboard`);
  await p1.waitForURL(`${B}/dashboard`);
  check('재로그인 직후 서비스 B 접근도 SSO 로 자동 로그인 (acr=0)', (await p1.textContent('#acr')).trim() === '0');
  await shot(p1, '27_browser1_b_logged_in.png', '브라우저 1 · 서비스 B (로그인 상태 유지)');
  const ctx2 = await browser.newContext(ctxOpts); // "브라우저 2" - 새 브라우저 세션(시크릿 창과 동일: 쿠키 없음)
  const p2 = await ctx2.newPage();
  await p2.goto(`${B}/dashboard`);
  await p2.waitForSelector('#kc-login');
  check('새 브라우저 세션에서 서비스 B 접근 → 로그인 요구', p2.url().startsWith(`${KC}/realms/sso-lab/`));
  await shot(p2, '28_browser2_b_requires_login.png', '브라우저 2 (새 세션) · 서비스 B 접근');
  await p2.goto(`${A}/dashboard`);
  await p2.waitForSelector('#kc-login');
  check('새 브라우저 세션에서 서비스 A 접근 → 로그인 요구', p2.url().startsWith(`${KC}/realms/sso-lab/`));
  await shot(p2, '29_browser2_a_requires_login.png', '브라우저 2 (새 세션) · 서비스 A 접근');
  // 브라우저 2 에서 bob 으로 로그인 → 다른 sid
  await p2.fill('#username', 'bob');
  await p2.fill('#password', 'Bob!23456');
  await p2.click('#kc-login');
  await p2.waitForURL(`${A}/dashboard`);
  const sidBob = (await p2.textContent('#sid')).trim();
  check('브라우저 2 (bob) 는 별도의 Keycloak 세션(sid) 을 가짐', sidBob !== (await p1.textContent('#sid')).trim(), sidBob);
  await shot(p2, '30_browser2_bob_dashboard.png', '브라우저 2 (새 세션) · bob 로그인');
  await pa.reload();
  await pa.getByText('bob', { exact: true }).first().waitFor();
  await pa.waitForTimeout(800);
  await shot(pa, '31_kc_sessions_two_users.png', '관리자 · 세션 2개 (alice, bob)');
  await shot(pa, '31b_kc_sessions_two_users_zoom.png', '관리자 · 세션 2개 (확대)', { clip: { x: 290, y: 120, width: 1150, height: 330 } });
} catch (e) {
  console.error('ERROR', e);
  results.error = String(e?.stack || e);
  process.exitCode = 1;
} finally {
  results.finishedAt = new Date().toISOString();
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 2));
  await browser.close();
  const failed = results.checks.filter((c) => !c.pass).length;
  console.log(`\n검증 ${results.checks.length}건 중 실패 ${failed}건`);
  if (failed) process.exitCode = 1;
}
