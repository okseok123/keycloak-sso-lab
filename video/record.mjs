// =====================================================================
// 발표 영상 — 브라우저 자동 시연 녹화
//  가상 디스플레이(Xvfb)에 실제 Chromium 창(주소창 포함)을 띄워 과제 요구사항 순서대로 조작하고,
//  ffmpeg(x11grab)로 화면을 녹화한다. 자막 타이밍은 output/work/demo-captions.json 에 기록한다.
//  실행: scripts/make-video.sh (컨테이너 안에서 Xvfb + 이 스크립트 + compose.mjs 실행)
// =====================================================================
import { chromium } from 'playwright';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const A = 'http://app-a.localhost:3001';
const B = 'http://app-b.localhost:3002';
const KC = 'http://sso.localhost:8080';
const USER = { username: 'alice', password: 'Alice!2345' };
const ADMIN = { username: 'admin', password: 'admin' };

const W = 1920; // 녹화 폭
const BH = 950; // 브라우저 창 높이 (그 아래 130px 은 자막 영역)
const DPR = 1.25; // 화면 배율 (영상에서 글자가 잘 보이도록)
const FPS = 30;
const WORK = path.resolve('output/work');
fs.mkdirSync(WORK, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ------------------------------------------------------------------ 화면 오버레이 (클릭 효과 · 브라우저 라벨)
// 마우스는 xdotool 로 실제 X 포인터를 움직이므로 녹화에 커서가 그대로 보인다. 여기서는 클릭 위치만 강조한다.
const overlayScript = (label, color) => `(() => {
  if (window.top !== window || window.__demoOverlay) return; window.__demoOverlay = 1;
  const boot = () => {
    const root = document.body || document.documentElement;
    addEventListener('mousedown', (e) => {
      const r = document.createElement('div');
      Object.assign(r.style, { position: 'fixed', left: (e.clientX - 24) + 'px', top: (e.clientY - 24) + 'px', width: '48px', height: '48px', borderRadius: '50%', border: '3px solid #F59E0B', background: 'rgba(245,158,11,.28)', zIndex: '2147483646', pointerEvents: 'none', transition: 'transform .5s ease-out, opacity .5s ease-out', transform: 'scale(.35)', opacity: '1' });
      root.appendChild(r);
      requestAnimationFrame(() => requestAnimationFrame(() => { r.style.transform = 'scale(1.35)'; r.style.opacity = '0'; }));
      setTimeout(() => r.remove(), 700);
    }, true);
    if (${JSON.stringify(label)}) {
      const b = document.createElement('div');
      b.textContent = ${JSON.stringify(label)};
      Object.assign(b.style, { position: 'fixed', right: '16px', bottom: '14px', zIndex: '2147483645', pointerEvents: 'none', background: ${JSON.stringify(color)}, color: '#fff', font: '700 15px "Noto Sans CJK KR", sans-serif', padding: '7px 14px', borderRadius: '9px', boxShadow: '0 6px 18px rgba(0,0,0,.28)' });
      root.appendChild(b);
    }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();`;

// ------------------------------------------------------------------ 브라우저 (창 = 새 프로필 = 새 브라우저 세션)
async function openBrowser(n, url, label, color) {
  const dir = fs.mkdtempSync(`/tmp/demo-browser${n}-`);
  fs.mkdirSync(path.join(dir, 'Default'), { recursive: true });
  // 비밀번호 저장 팝업 · 번역 팝업이 화면을 가리지 않도록 끈다
  fs.writeFileSync(path.join(dir, 'Default', 'Preferences'), JSON.stringify({
    credentials_enable_service: false,
    profile: { password_manager_enabled: false },
    translate: { enabled: false },
    intl: { accept_languages: 'ko-KR,ko' },
  }));
  const ctx = await chromium.launchPersistentContext(dir, {
    headless: false,
    viewport: null,
    locale: 'ko-KR',
    timezoneId: 'Asia/Seoul',
    bypassCSP: true,
    args: [
      '--window-position=0,0',
      `--window-size=${Math.round(W / DPR)},${Math.round(BH / DPR)}`,
      `--force-device-scale-factor=${DPR}`,
      '--lang=ko-KR', '--no-first-run', '--no-default-browser-check',
    ],
    ignoreDefaultArgs: ['--enable-automation'],
  });
  await ctx.addInitScript(overlayScript(label, color));
  const page = ctx.pages()[0] || (await ctx.newPage());
  await page.goto(url);
  return { ctx, page };
}

// 새 창/탭은 주소창에 포커스(파란 선택 영역)가 남는다. 페이지 빈 곳을 실제로 클릭해 포커스를 본문으로 옮긴다.
async function focusPage(p, cssX = 40, cssY = null) {
  const y = cssY ?? (await p.evaluate(() => innerHeight - 60));
  await moveTo(p, cssX, y, 250);
  xdo('click', '1');
  await sleep(200);
}

// ------------------------------------------------------------------ 녹화기
async function startRecorder(file) {
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-stats', '-f', 'x11grab', '-draw_mouse', '1', '-framerate', String(FPS),
    '-video_size', `${W}x${BH}`, '-i', `${process.env.DISPLAY}+0,0`,
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p', file], { stdio: ['pipe', 'ignore', 'pipe'] });
  return new Promise((resolve, reject) => {
    let started = false;
    ff.stderr.on('data', (d) => {
      const m = /frame=\s*(\d+)/.exec(d.toString());
      if (m && !started) { started = true; resolve({ ff, t0: Date.now() - (Number(m[1]) / FPS) * 1000 }); }
    });
    ff.on('exit', (code) => { if (!started) reject(new Error(`ffmpeg 종료 (code ${code})`)); });
  });
}
const stopRecorder = (ff) => new Promise((resolve) => { ff.on('exit', resolve); ff.stdin.write('q'); });

// ------------------------------------------------------------------ 자막 타임라인
const caps = [];
let t0 = 0;
let minEnd = 0;
let tag = '';
const el = () => (Date.now() - t0) / 1000;
const readTime = (s) => Math.min(7, Math.max(2.6, 1.0 + [...s].length * 0.085));
// narrate: 자막을 띄우고 바로 다음 동작을 진행 (동작을 예고·설명하는 자막)
async function narrate(text, newTag) {
  if (newTag) tag = newTag;
  if (el() < minEnd) await sleep((minEnd - el()) * 1000); // 앞 자막이 읽힐 시간을 보장
  const s = el();
  if (caps.length && caps.at(-1).end == null) caps.at(-1).end = s;
  if (text) { caps.push({ start: s, end: null, text, tag }); minEnd = s + readTime(text); }
}
// say: 자막을 띄우고 다 읽힐 때까지 화면을 그대로 둔다 (결과를 설명하는 자막)
async function say(text, newTag) {
  await narrate(text, newTag);
  if (el() < minEnd) await sleep((minEnd - el()) * 1000);
}

// ------------------------------------------------------------------ 조작 헬퍼 (사람이 하는 속도로, 실제 X 포인터 사용)
const xdo = (...args) => execFileSync('xdotool', args.map(String));
let pointer = { x: W / 2, y: BH / 2 };
// 페이지 CSS 좌표 → 화면 좌표 (창은 (0,0) 에 있고, 위쪽은 탭·주소창 영역)
async function toScreen(p, x, y) {
  const top = await p.evaluate(() => outerHeight - innerHeight);
  return { x: Math.round(x * DPR), y: Math.round((top + y) * DPR) };
}
async function moveTo(p, x, y, ms = 650) {
  const to = await toScreen(p, x, y);
  const from = pointer;
  const steps = Math.max(8, Math.round(ms / 22));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
    xdo('mousemove', Math.round(from.x + (to.x - from.x) * e), Math.round(from.y + (to.y - from.y) * e));
    await sleep(ms / steps);
  }
  pointer = to;
}
const loc = (p, t) => (typeof t === 'string' ? p.locator(t) : t).first();
async function reveal(p, target, block = 'center') {
  const l = loc(p, target);
  await l.waitFor({ state: 'visible' });
  const inView = await l.evaluate((n) => { const r = n.getBoundingClientRect(); return r.top >= 70 && r.bottom <= innerHeight - 10; });
  if (!inView) {
    await l.evaluate((n, b) => n.scrollIntoView({ behavior: 'smooth', block: b }), block);
    await sleep(900);
  }
  return l;
}
async function click(p, target, { pre = 350 } = {}) {
  const l = await reveal(p, target);
  const b = await l.boundingBox();
  await moveTo(p, b.x + b.width / 2, b.y + b.height / 2);
  await sleep(pre);
  xdo('click', '1');
}
async function type(p, target, text, delay = 55) {
  await click(p, target, { pre: 150 });
  await p.keyboard.type(text, { delay });
}
async function mark(p, target, block = 'center') {
  const l = await reveal(p, target, block);
  await p.evaluate(() => document.querySelectorAll('[data-demo-mark]').forEach((n) => { n.style.outline = ''; n.removeAttribute('data-demo-mark'); }));
  await l.evaluate((n) => { n.setAttribute('data-demo-mark', '1'); n.style.outline = '4px solid #F59E0B'; n.style.outlineOffset = '5px'; });
  return l;
}
async function scrollTop(p) { await p.evaluate(() => scrollTo({ top: 0, behavior: 'smooth' })); await sleep(700); }
const until = (p, url) => p.waitForURL(url, { timeout: 20000 });

// ------------------------------------------------------------------ 시나리오
const { ctx: b1, page: p1init } = await openBrowser(1, `${A}/`, '브라우저 1', '#0F766E');
const p1 = p1init;
await sleep(800);
await focusPage(p1);
await sleep(600);
const { ff, t0: start } = await startRecorder(path.join(WORK, 'demo-raw.mp4'));
t0 = start;
let b2;
const values = {};
try {
  // ① 서비스 A 로그인 ---------------------------------------------------------
  await sleep(800);
  await say('브라우저 1에서 서비스 A(CryptoVault, app-a.localhost:3001)에 접속했습니다. 아직 로그인하지 않은 상태입니다.', '① 서비스 A 로그인');
  await mark(p1, '#login-btn');
  await say('로그인 버튼을 누르면 서비스 A는 비밀번호를 직접 받지 않고 Keycloak(sso.localhost)으로 리다이렉트합니다.');
  await click(p1, '#login-btn');
  await p1.waitForSelector('#kc-login');
  await narrate('주소창이 sso.localhost로 바뀌었습니다. Keycloak 로그인 화면에서 alice 계정으로 로그인합니다.');
  await type(p1, '#username', USER.username, 90);
  await type(p1, '#password', USER.password, 70);
  await sleep(300);
  await click(p1, '#kc-login');
  await until(p1, `${A}/dashboard`);
  values.sidA = (await p1.textContent('#sid')).trim();
  values.authA = (await p1.textContent('#auth-time')).trim();
  await say('인가 코드를 토큰으로 교환해 서비스 A 로그인이 완료되었습니다.');
  await mark(p1, '#sso-status');
  await say('acr = 1 : 이번 요청에서 Keycloak 로그인 화면으로 비밀번호 인증을 했다는 뜻입니다.');
  await mark(p1, p1.locator('#sid').locator('xpath=ancestor::table[1]'));
  await say(`Keycloak 세션 ID(sid ${values.sidA.slice(0, 8)}…)와 최초 인증 시각을 기억해 두세요. 서비스 B에서 같은 값이 나오면 SSO입니다.`);

  // ② 서비스 A 암호 기능 -------------------------------------------------------
  await scrollTop(p1);
  await narrate('서비스 A의 암호화 메모 기능입니다. 메모는 사용자별 키(HKDF-SHA256)로 AES-256-GCM 암호화되어 저장됩니다.', '② 서비스 A · AES-256-GCM');
  await click(p1, p1.locator('nav a[href="/vault"]'));
  await p1.waitForURL(`${A}/vault`);
  await click(p1, p1.locator('a[href="/vault/new"]'));
  await p1.waitForSelector('#content');
  await type(p1, '#title', '서버 접속 정보', 80);
  await type(p1, '#content', 'DB 관리자 비밀번호: Kc-Lab#2026!\nVPN OTP 시드: JBSWY3DPEHPK3PXP', 40);
  await click(p1, '#save-note');
  await p1.waitForSelector('#plain');
  await mark(p1, '#stored');
  await say('서버에는 평문이 아니라 암호문(ct)·IV·인증 태그(tag)만 저장됩니다.');
  await mark(p1, '#plain');
  await say('본인 키로 복호화하면 GCM 인증 태그 검증에 성공하고 원문이 표시됩니다.');
  await say('이제 변조 공격을 시뮬레이션합니다. 암호문 변조, AAD 불일치, 다른 사용자 키로 복호화를 시도합니다.');
  await click(p1, '#tamper-btn');
  await p1.waitForSelector('#tamper-result');
  await mark(p1, '#tamper-result', 'start');
  await say('세 가지 공격 모두 GCM 인증 태그 검증에서 거부되었습니다. 암호문을 바꾸면 복호화 자체가 실패합니다.');

  // ③ 서비스 B SSO ------------------------------------------------------------
  await p1.goto(`${A}/dashboard`);
  await mark(p1, '#go-other');
  await say('다시 서비스 A 대시보드입니다. 같은 브라우저에서 서비스 B(SignDesk)로 이동해 보겠습니다.', '③ 서비스 B · SSO 확인');
  await click(p1, '#go-other');
  await until(p1, `${B}/dashboard`);
  values.sidB = (await p1.textContent('#sid')).trim();
  values.authB = (await p1.textContent('#auth-time')).trim();
  values.acrB = (await p1.textContent('#acr')).trim();
  await say('로그인 화면 없이 바로 서비스 B 대시보드가 열렸습니다. Keycloak을 거쳤지만 비밀번호를 묻지 않았습니다.');
  await mark(p1, '#sso-status');
  await say(`acr = ${values.acrB} : 비밀번호 없이 Keycloak SSO 세션 쿠키로 인증되었다는 뜻입니다.`);
  await mark(p1, p1.locator('#sid').locator('xpath=ancestor::table[1]'));
  await say(`sid ${values.sidB.slice(0, 8)}… 와 최초 인증 시각이 서비스 A와 같습니다${values.sidA === values.sidB && values.authA === values.authB ? '' : ' (불일치!)'}. 두 서비스가 하나의 Keycloak 세션을 공유합니다.`);

  // ④ 서비스 B 전자서명 --------------------------------------------------------
  await scrollTop(p1);
  await narrate('서비스 B의 전자서명 기능입니다. 문서를 SHA-256으로 해시하고 사용자 Ed25519 개인키로 서명합니다.', '④ 서비스 B · Ed25519 전자서명');
  await click(p1, p1.locator('nav a[href="/sign"]'));
  await p1.waitForSelector('#sign-btn');
  await type(p1, '#title', '실습 장비 구매 품의서', 80);
  await type(p1, '#content', '품목: Keycloak 실습용 서버 1대\n금액: 1,200,000원', 45);
  await click(p1, '#sign-btn');
  await p1.waitForSelector('#sig-status');
  await mark(p1, '#sig-status');
  await say('서명이 생성되었고, 서명자 공개키로 검증하면 유효합니다.');
  await click(p1, '#open-verify');
  await p1.waitForSelector('#verify-btn');
  await click(p1, '#verify-btn');
  await p1.waitForSelector('#verify-result .ok');
  await mark(p1, '#verify-result', 'start');
  await say('공개 검증 페이지에서 원본 문서를 검증하면 "서명 유효"입니다.');
  await narrate('이번에는 금액을 1,200,000원 → 9,200,000원으로 한 글자만 바꾸고 다시 검증합니다.');
  const ta = await reveal(p1, '#content');
  const text = await ta.inputValue();
  await click(p1, '#content', { pre: 150 });
  await ta.evaluate((n) => { const i = n.value.indexOf('1,200,000'); n.setSelectionRange(i, i + 1); });
  await sleep(500);
  await p1.keyboard.type('9', { delay: 120 });
  await sleep(600);
  await click(p1, '#verify-btn');
  await p1.waitForSelector('#verify-result .bad');
  await mark(p1, '#verify-result', 'start');
  await say('해시가 달라져 서명 검증이 실패했습니다. 문서 위변조가 탐지됩니다.');
  void text;

  // ⑤ Keycloak 관리 콘솔에서 세션 확인 ------------------------------------------
  await narrate('새 탭에서 Keycloak 관리 콘솔을 열어 sso-lab 영역의 활성 세션을 확인합니다.', '⑤ Keycloak 세션 확인');
  const pa = await b1.newPage();
  await pa.goto(`${KC}/admin/master/console/`);
  await pa.waitForSelector('#kc-login');
  await type(pa, '#username', ADMIN.username, 90);
  await type(pa, '#password', ADMIN.password, 90);
  await click(pa, '#kc-login');
  await pa.waitForURL(/\/admin\/master\/console/);
  await pa.goto(`${KC}/admin/master/console/#/sso-lab/sessions`);
  await pa.getByText('alice', { exact: true }).first().waitFor();
  await sleep(800);
  // 관리 콘솔 표는 바깥 테두리가 잘리므로, 해당 행의 칸에 배경색과 위·아래 선을 칠해 강조한다
  await pa.locator('table tbody tr').filter({ hasText: 'alice' }).first().evaluate((tr) => tr.querySelectorAll('td').forEach((td) => {
    td.style.background = '#FEF3C7';
    td.style.boxShadow = 'inset 0 3px 0 #F59E0B, inset 0 -3px 0 #F59E0B';
  }));
  await say('alice의 SSO 세션 하나에 service-a와 service-b 두 클라이언트가 함께 연결되어 있습니다.');

  // ⑥ 로그아웃 테스트 -----------------------------------------------------------
  await p1.bringToFront();
  await p1.goto(`${B}/dashboard`);
  await say('서비스 B에서 "SSO 로그아웃"을 누릅니다. Keycloak 세션이 종료되고 서비스 A·B에 백채널 로그아웃이 전파됩니다.', '⑥ 로그아웃 테스트');
  await mark(p1, '#logout-global');
  await sleep(500);
  await click(p1, '#logout-global');
  await until(p1, `${B}/logged-out`);
  await say('로그아웃이 완료되었습니다. 이제 서비스 A 대시보드에 다시 접근해 봅니다.');
  await sleep(1200);
  await click(p1, p1.locator(`a[href="${A}/dashboard"]`));
  await p1.waitForSelector('#kc-login');
  await say('서비스 A도 다시 Keycloak 로그인 화면을 요구합니다. 로그아웃하지 않은 서비스까지 세션이 파기되었습니다.');
  await p1.goto(`${B}/dashboard`);
  await p1.waitForSelector('#kc-login');
  await say('서비스 B 역시 다시 인증을 요구합니다.');
  await pa.bringToFront();
  await pa.reload();
  await pa.waitForTimeout(1500);
  await say('관리 콘솔에서도 alice의 세션이 사라졌습니다.');
  await sleep(1500);

  // ⑦ 새 브라우저 세션 ----------------------------------------------------------
  await p1.bringToFront();
  await narrate('브라우저 1에서 다시 로그인해 둡니다.', '⑦ 새 브라우저 세션');
  await type(p1, '#username', USER.username, 70);
  await type(p1, '#password', USER.password, 60);
  await click(p1, '#kc-login');
  await until(p1, `${B}/dashboard`);
  await mark(p1, '#sso-status');
  await say('브라우저 1은 다시 로그인된 상태입니다.');
  await say('이제 쿠키를 공유하지 않는 완전히 새로운 브라우저(브라우저 2)를 열어 서비스 B에 접근합니다.');
  let p2;
  ({ ctx: b2, page: p2 } = await openBrowser(2, `${B}/dashboard`, '브라우저 2 · 새 세션', '#6D28D9'));
  await p2.waitForSelector('#kc-login');
  await focusPage(p2);
  await say('새 브라우저 세션에서는 Keycloak 세션 쿠키가 없으므로 다시 로그인 화면이 나타납니다.');
  await p2.goto(`${A}/dashboard`);
  await p2.waitForSelector('#kc-login');
  await say('서비스 A도 마찬가지입니다. SSO는 사용자 단위가 아니라 브라우저의 Keycloak 세션 단위로 동작합니다.');
  await b2.close();
  b2 = null;
  await sleep(600);
  await say('브라우저 2를 닫으면, 기존 브라우저 1은 여전히 로그인 상태로 남아 있습니다.');
  await sleep(1500);
  await say(null);
  await sleep(800);
} finally {
  if (caps.length && caps.at(-1).end == null) caps.at(-1).end = el();
  const duration = el();
  await stopRecorder(ff);
  fs.writeFileSync(path.join(WORK, 'demo-captions.json'), JSON.stringify({ duration, caps, values }, null, 2));
  if (b2) await b2.close().catch(() => {});
  await b1.close().catch(() => {});
  console.log(`녹화 완료: ${duration.toFixed(1)}초, 자막 ${caps.length}개`);
}
