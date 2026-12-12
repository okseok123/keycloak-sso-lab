// =====================================================================
// Keycloak SSO 실습 발표자료 생성 (pptxgenjs)
//   입력: ../capture/output/shots/*.png, ../capture/output/results.json
//   출력: ./Keycloak_SSO_실습_발표자료.pptx
// =====================================================================
const fs = require('fs');
const path = require('path');
const pptxgen = require('pptxgenjs');
const isz = require('image-size');

const sizeOf = isz.imageSize || isz;
// 테마 색상(theme1.xml) 기록 도구. 없으면 Office 기본 팔레트로 표시되므로 경고만 출력
let applyTheme = async () => console.warn('[warn] apply_theme.js 를 찾지 못해 테마 색상을 적용하지 않았습니다 (SKILL_DIR 확인)');
try {
  ({ applyTheme } = require(path.join(process.env.SKILL_DIR || '/skill', 'scripts/apply_theme.js')));
} catch { /* optional */ }

const SHOTS = path.resolve(__dirname, '../capture/output/shots');
const R = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../capture/output/results.json'), 'utf8'));
const REPO = process.env.REPO_URL || 'https://github.com/okseok123/keycloak-sso-lab';
const OUT = path.resolve(__dirname, 'Keycloak_SSO_실습_발표자료.pptx');

const THEME = {
  name: 'SSO Lab',
  headFontFace: '맑은 고딕',
  bodyFontFace: '맑은 고딕',
  colors: {
    dk1: '0F172A', lt1: 'FFFFFF', dk2: '0B1F33', lt2: 'F1F5F9',
    accent1: '0F766E', // 서비스 A (teal)
    accent2: '6D28D9', // 서비스 B (violet)
    accent3: 'D97706', // Keycloak (amber)
    accent4: 'DC2626', // 실패/로그아웃 (red)
    accent5: '15803D', // 성공 (green)
    accent6: '64748B', // 보조 (slate)
    hlink: '0E7490', folHlink: '6D28D9',
  },
};
const HEX = { navy: '0B1F33', ink: '0F172A', mut: '64748B', line: 'CBD5E1', soft: 'F1F5F9', white: 'FFFFFF' };

const pres = new pptxgen();
pres.layout = 'LAYOUT_WIDE'; // 13.333 x 7.5
pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
pres.title = 'Keycloak 기반 SSO 구축 및 동작 검증';
pres.subject = 'Keycloak SSO 실습 과제';
pres.author = 'SSO Lab';
const C = pres.SchemeColor;
const MONO = 'Consolas';

// ------------------------------------------------------------------ 레이아웃
pres.defineSlideMaster({
  title: 'TITLE_DARK',
  background: { color: HEX.navy },
  objects: [
    { placeholder: { options: { name: 'title', type: 'title', x: 0.7, y: 2.1, w: 7.6, h: 1.7, fontSize: 40, bold: true, color: C.background1, align: 'left', valign: 'top', margin: 0 }, text: '' } },
    { placeholder: { options: { name: 'body', type: 'body', x: 0.7, y: 3.95, w: 7.6, h: 1.0, fontSize: 18, color: C.background2, valign: 'top', margin: 0 }, text: '' } },
  ],
});
pres.defineSlideMaster({
  title: 'CONTENT',
  background: { color: HEX.white },
  margin: [0.5, 0.5, 0.6, 0.5],
  objects: [
    { placeholder: { options: { name: 'title', type: 'title', x: 0.5, y: 0.32, w: 12.33, h: 0.78, fontSize: 30, bold: true, color: C.text2, valign: 'middle', margin: 0 }, text: '' } },
    { text: { text: 'Keycloak SSO 실습 · CryptoVault & SignDesk', options: { x: 0.5, y: 7.02, w: 6, h: 0.3, fontSize: 10, color: C.accent6, margin: 0 } } },
  ],
  slideNumber: { x: 12.33, y: 7.02, w: 0.5, h: 0.3, fontSize: 10, color: C.accent6, align: 'right' },
});
pres.defineSlideMaster({
  title: 'CLOSING_DARK',
  background: { color: HEX.navy },
  objects: [
    { placeholder: { options: { name: 'title', type: 'title', x: 0.7, y: 0.6, w: 11.9, h: 0.9, fontSize: 36, bold: true, color: C.background1, valign: 'middle', margin: 0 }, text: '' } },
  ],
  slideNumber: { x: 12.33, y: 7.02, w: 0.5, h: 0.3, fontSize: 10, color: C.background2, align: 'right' },
});

// ------------------------------------------------------------------ 공통 헬퍼
let objSeq = 0;
const oname = (p) => `${p}-${++objSeq}`;
const shadow = () => ({ type: 'outer', color: '0F172A', opacity: 0.16, blur: 8, offset: 2, angle: 90 });

function contentSlide(section, title) {
  const s = pres.addSlide({ masterName: 'CONTENT', sectionTitle: section });
  s.addText(title, { placeholder: 'title' });
  return s;
}

// 스크린샷 카드: 비율 유지(contain), 그림자, 아래 캡션, 좌상단 번호 배지
function shot(slide, file, box, opt = {}) {
  const p = path.join(SHOTS, file);
  const { width, height } = sizeOf(p);
  const capH = opt.caption ? (opt.capH || 0.5) : 0;
  const availH = box.h - capH;
  let iw = box.w;
  let ih = (box.w * height) / width;
  if (ih > availH) { ih = availH; iw = (ih * width) / height; }
  const ix = box.x + (opt.alignLeft ? 0 : (box.w - iw) / 2);
  const iy = box.y;
  slide.addShape(pres.shapes.RECTANGLE, { x: ix, y: iy, w: iw, h: ih, fill: { color: C.background1 }, line: { color: HEX.line, width: 0.75 }, shadow: shadow(), objectName: oname('shot-frame') });
  slide.addImage({ path: p, x: ix, y: iy, w: iw, h: ih, altText: opt.caption || file, objectName: oname('shot') });
  if (opt.caption) {
    slide.addText(opt.caption, { x: ix, y: iy + ih + 0.1, w: iw, h: capH - 0.1, fontSize: opt.capSize || 12, color: C.text1, valign: 'top', margin: 0, isTextBox: true, objectName: oname('caption') });
  }
  if (opt.badge) badge(slide, opt.badge, ix - 0.2, iy - 0.2, opt.badgeColor || C.accent3);
  return { x: ix, y: iy, w: iw, h: ih };
}

function badge(slide, text, x, y, color, d = 0.44) {
  slide.addShape(pres.shapes.OVAL, { x, y, w: d, h: d, fill: { color }, line: { color: HEX.white, width: 1.5 }, objectName: oname('badge') });
  slide.addText(String(text), { x, y, w: d, h: d, fontSize: d > 0.4 ? 15 : 12, bold: true, color: C.background1, align: 'center', valign: 'middle', margin: 0, isTextBox: true, objectName: oname('badge-text') });
}

function card(slide, { x, y, w, h, fill = C.background2, line }) {
  slide.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w, h, rectRadius: 0.08, fill: { color: fill }, line: line ? { color: line, width: 1 } : { type: 'none' }, objectName: oname('card') });
}

function arrow(slide, x1, y1, x2, y2, { color = HEX.ink, width = 1.75, dash, both, label, labelOpt } = {}) {
  const opts = {
    x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1),
    line: { color, width, endArrowType: 'triangle', ...(both ? { beginArrowType: 'triangle' } : {}), ...(dash ? { dashType: dash } : {}) },
    flipH: x2 < x1, flipV: y2 < y1, objectName: oname('arrow'),
  };
  slide.addShape(pres.shapes.LINE, opts);
  if (label) slide.addText(label, { isTextBox: true, margin: 0, fontSize: 11, color: C.text1, ...labelOpt, objectName: oname('arrow-label') });
}

const bullets = (items, o = {}) => items.map((t, i) => ({ text: t, options: { bullet: o.num ? { type: 'number' } : true, breakLine: i < items.length - 1, paraSpaceAfter: o.space ?? 6 } }));

const tableBorder = { type: 'solid', pt: 0.75, color: 'E2E8F0' };
function hdr(cells, fill = C.text2) {
  return cells.map((t) => ({ text: t, options: { bold: true, color: C.background1, fill: { color: fill }, fontSize: 13 } }));
}

const shortSid = (s) => s;
const authTimeText = (s) => (s || '').replace(/\s*\(\d+\)\s*$/, '');

// =================================================================== 1. 표지
pres.addSection({ title: '표지 · 개요' });
{
  const s = pres.addSlide({ masterName: 'TITLE_DARK', sectionTitle: '표지 · 개요' });
  s.addText('Keycloak 기반 SSO 구축 및 동작 검증', { placeholder: 'title' });
  s.addText('서비스 A · CryptoVault (AES-256-GCM 암호화 메모)\n서비스 B · SignDesk (Ed25519 전자서명)', { placeholder: 'body' });
  s.addText('[과목명]   ·   [이름]   ·   [학번]   ·   2026. 12', { x: 0.7, y: 5.75, w: 7.6, h: 0.4, fontSize: 14, color: C.background2, margin: 0, isTextBox: true, objectName: 'cover-meta' });
  // 오른쪽: 구성 모티프 (Keycloak 중심, A/B 연결)
  const kc = { x: 9.55, y: 1.55, d: 1.7 };
  const a = { x: 8.7, y: 4.35, d: 1.5 };
  const b = { x: 11.0, y: 4.35, d: 1.5 };
  arrow(s, a.x + 1.0, a.y + 0.1, kc.x + 0.45, kc.y + 1.55, { color: 'FCD34D', width: 2, both: true });
  arrow(s, b.x + 0.5, b.y + 0.1, kc.x + 1.25, kc.y + 1.55, { color: 'FCD34D', width: 2, both: true });
  s.addShape(pres.shapes.OVAL, { x: kc.x, y: kc.y, w: kc.d, h: kc.d, fill: { color: C.accent3 }, line: { type: 'none' }, objectName: 'cover-kc' });
  s.addText([{ text: 'Keycloak', options: { bold: true, fontSize: 16, breakLine: true } }, { text: 'IdP · SSO', options: { fontSize: 12 } }], { x: kc.x, y: kc.y, w: kc.d, h: kc.d, color: C.background1, align: 'center', valign: 'middle', margin: 0, isTextBox: true, objectName: 'cover-kc-t' });
  s.addShape(pres.shapes.OVAL, { x: a.x, y: a.y, w: a.d, h: a.d, fill: { color: C.accent1 }, line: { type: 'none' }, objectName: 'cover-a' });
  s.addText([{ text: 'A', options: { bold: true, fontSize: 26, breakLine: true } }, { text: 'CryptoVault', options: { fontSize: 11 } }], { x: a.x, y: a.y, w: a.d, h: a.d, color: C.background1, align: 'center', valign: 'middle', margin: 0, isTextBox: true, objectName: 'cover-a-t' });
  s.addShape(pres.shapes.OVAL, { x: b.x, y: b.y, w: b.d, h: b.d, fill: { color: C.accent2 }, line: { type: 'none' }, objectName: 'cover-b' });
  s.addText([{ text: 'B', options: { bold: true, fontSize: 26, breakLine: true } }, { text: 'SignDesk', options: { fontSize: 11 } }], { x: b.x, y: b.y, w: b.d, h: b.d, color: C.background1, align: 'center', valign: 'middle', margin: 0, isTextBox: true, objectName: 'cover-b-t' });
  s.addText('한 번 로그인으로 두 서비스 이용', { x: 8.6, y: 6.15, w: 4.0, h: 0.35, fontSize: 13, italic: true, color: 'FCD34D', align: 'center', margin: 0, isTextBox: true, objectName: 'cover-tag' });
  s.addNotes('Keycloak을 인증 서버로 두고 두 개의 웹 서비스에 SSO를 적용한 실습 발표입니다. 서비스 A는 AES-256-GCM으로 메모를 암호화해 저장하는 CryptoVault, 서비스 B는 Ed25519 전자서명으로 문서 위변조를 검증하는 SignDesk입니다.');
}

// =================================================================== 2. 수행 요약
{
  const s = contentSlide('표지 · 개요', '과제 수행 요약');
  const items = [
    ['웹 서비스 A · B 구현', 'CryptoVault(암호화 메모) · SignDesk(전자서명)\nNode.js 20 + Express, Docker 컨테이너'],
    ['Keycloak 인증 연동', 'OIDC Authorization Code + PKCE(S256)\n서비스별 Confidential Client'],
    ['SSO 동작 검증', 'A 로그인 후 B 접속 시 로그인 화면 0회\n두 서비스의 Keycloak sid · auth_time 동일'],
    ['로그아웃 · 새 세션 테스트', 'SSO 로그아웃 → 백채널 로그아웃 전파\n새 브라우저 세션은 다시 인증 요구'],
    ['SSO 동작 원리 정리', 'IdP 세션 쿠키 + 서명된 토큰 검증\n+ 로그아웃 전파 구조 설명'],
    ['가점 #2 · 암호학 기술', 'AES-256-GCM · HKDF · Ed25519\nSHA-256 · RS256 JWT · PKCE · HMAC'],
  ];
  const colX = [0.5, 4.55];
  const rowY = [1.45, 3.25, 5.05];
  items.forEach(([t, d], i) => {
    const x = colX[i % 2];
    const y = rowY[Math.floor(i / 2)];
    card(s, { x, y, w: 3.8, h: 1.55 });
    badge(s, i + 1, x + 0.22, y + 0.22, i === 5 ? C.accent3 : C.text2, 0.42);
    s.addText(t, { x: x + 0.8, y: y + 0.2, w: 2.85, h: 0.45, fontSize: 15, bold: true, color: C.text2, margin: 0, valign: 'middle', isTextBox: true, objectName: oname('sum-title') });
    s.addText(d, { x: x + 0.8, y: y + 0.7, w: 2.9, h: 0.75, fontSize: 11.5, color: C.text1, margin: 0, valign: 'top', isTextBox: true, objectName: oname('sum-desc') });
  });
  // 오른쪽 수치 패널
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: 8.75, y: 1.45, w: 4.08, h: 5.15, rectRadius: 0.1, fill: { color: C.text2 }, line: { type: 'none' }, objectName: 'stat-panel' });
  const passed = R.checks.filter((c) => c.pass).length;
  const stats = [
    [`${passed} / ${R.checks.length}`, '자동 검증 항목 통과 (Playwright)', 'FCD34D'],
    [`${fs.readdirSync(SHOTS).filter((f) => f.endsWith('.png')).length}장`, '실행 화면 자동 캡처', '5EEAD4'],
    ['3개', '컨테이너 (Keycloak · 서비스 A · B)', 'C4B5FD'],
  ];
  stats.forEach(([v, l, col], i) => {
    const y = 1.75 + i * 1.6;
    s.addText(v, { x: 9.1, y, w: 3.5, h: 0.85, fontSize: 44, bold: true, color: col, margin: 0, isTextBox: true, objectName: oname('stat-v') });
    s.addText(l, { x: 9.1, y: y + 0.85, w: 3.5, h: 0.4, fontSize: 13, color: C.background2, margin: 0, isTextBox: true, objectName: oname('stat-l') });
  });
  s.addNotes('과제 요구사항 여섯 가지를 모두 수행했습니다. 특히 SSO 검증은 사람이 눈으로만 확인하지 않고 Playwright로 브라우저를 자동 조작해 20개 항목을 판정했고, 그 과정의 화면을 자동으로 캡처해 발표자료에 사용했습니다.');
}

// =================================================================== 3. 시스템 구성도
pres.addSection({ title: '시스템 구성 · 환경' });
{
  const s = contentSlide('시스템 구성 · 환경', '시스템 구성도');
  // Docker 경계
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: 0.5, y: 4.05, w: 12.33, h: 2.8, rectRadius: 0.1, fill: { color: C.background2 }, line: { color: HEX.line, width: 1, dashType: 'dash' }, objectName: 'docker-boundary' });
  s.addText('Docker Compose 네트워크 (WSL2 Ubuntu 24.04)', { x: 0.8, y: 6.6, w: 6, h: 0.24, fontSize: 11, bold: true, color: C.accent6, margin: 0, isTextBox: true, objectName: 'docker-label' });
  const node = (x, y, w, h, color, title, host, lines, id) => {
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w, h, rectRadius: 0.1, fill: { color: C.background1 }, line: { color, width: 2 }, shadow: shadow(), objectName: `${id}-box` });
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w, h: 0.5, rectRadius: 0.1, fill: { color }, line: { type: 'none' }, objectName: `${id}-head` });
    s.addText(title, { x: x + 0.15, y, w: w - 0.3, h: 0.5, fontSize: 14, bold: true, color: C.background1, valign: 'middle', margin: 0, isTextBox: true, objectName: `${id}-title` });
    s.addText([{ text: host, options: { fontFace: MONO, bold: true, fontSize: 11.5, breakLine: true } }, ...lines.map((l, i) => ({ text: l, options: { fontSize: 11.5, breakLine: i < lines.length - 1 } }))],
      { x: x + 0.15, y: y + 0.58, w: w - 0.3, h: h - 0.65, color: C.text1, valign: 'top', margin: 0, isTextBox: true, objectName: `${id}-body` });
  };
  node(4.95, 1.3, 3.45, 1.5, C.text2, '사용자 브라우저', 'Chrome / Chromium', ['쿠키: KEYCLOAK_IDENTITY (sso)', 'a.sid (app-a) · b.sid (app-b)'], 'browser');
  node(0.8, 4.55, 3.45, 2.05, C.accent1, '서비스 A · CryptoVault', 'app-a.localhost:3001', ['Node.js 20 · Express', 'AES-256-GCM 암호화 메모', 'OIDC Client: service-a'], 'svc-a');
  node(4.95, 4.55, 3.45, 2.05, C.accent3, 'Keycloak 26.4 (IdP)', 'sso.localhost:8080', ['realm: sso-lab · OIDC', 'SSO 세션 · 사용자 · 클라이언트', 'RS256 서명키 (JWKS)'], 'kc');
  node(9.1, 4.55, 3.45, 2.05, C.accent2, '서비스 B · SignDesk', 'app-b.localhost:3002', ['Node.js 20 · Express', 'Ed25519 전자서명 문서', 'OIDC Client: service-b'], 'svc-b');
  // 프론트채널 (브라우저 경유)
  arrow(s, 5.3, 2.8, 3.6, 4.55, { both: true, color: HEX.ink });
  arrow(s, 6.675, 2.8, 6.675, 4.55, { both: true, color: HEX.ink });
  arrow(s, 8.05, 2.8, 9.75, 4.55, { both: true, color: HEX.ink });
  s.addText('로그인 요청 ·\nSSO 세션 확인', { x: 6.8, y: 3.2, w: 1.9, h: 0.6, fontSize: 10.5, color: C.text1, margin: 0, isTextBox: true, objectName: 'lbl-kc' });
  // 백채널 (서버 ↔ Keycloak)
  arrow(s, 4.25, 5.6, 4.95, 5.6, { both: true, dash: 'dash', color: 'B45309', width: 2 });
  arrow(s, 8.4, 5.6, 9.1, 5.6, { both: true, dash: 'dash', color: 'B45309', width: 2 });
  // 범례
  card(s, { x: 0.5, y: 1.3, w: 3.7, h: 2.25 });
  s.addText('통신 경로', { x: 0.7, y: 1.4, w: 3.3, h: 0.35, fontSize: 13, bold: true, color: C.text2, margin: 0, isTextBox: true, objectName: 'legend-title' });
  arrow(s, 0.72, 1.98, 1.27, 1.98, { color: HEX.ink });
  s.addText('프론트채널: 브라우저 리다이렉트\n(인가 요청 · code 전달 · 로그아웃)', { x: 1.4, y: 1.8, w: 2.75, h: 0.6, fontSize: 11, color: C.text1, margin: 0, isTextBox: true, objectName: 'legend-1' });
  arrow(s, 0.72, 2.78, 1.27, 2.78, { color: 'B45309', dash: 'dash', width: 2 });
  s.addText('백채널: 서버 ↔ Keycloak 직접\n(code→토큰 교환 · JWKS 공개키 ·\n백채널 로그아웃)', { x: 1.4, y: 2.55, w: 2.75, h: 0.9, fontSize: 11, color: C.text1, margin: 0, isTextBox: true, objectName: 'legend-2' });
  // 오른쪽 포인트
  card(s, { x: 9.13, y: 1.3, w: 3.7, h: 2.25 });
  s.addText('설계 포인트', { x: 9.33, y: 1.4, w: 3.3, h: 0.35, fontSize: 13, bold: true, color: C.text2, margin: 0, isTextBox: true, objectName: 'point-title' });
  s.addText(bullets(['세 서버를 서로 다른 호스트명으로 분리 → 서비스 간 쿠키 공유 불가', 'SSO 는 오직 Keycloak 세션으로만 성립', '서비스는 비밀번호를 저장하지 않음'], { space: 4 }),
    { x: 9.33, y: 1.8, w: 3.35, h: 1.7, fontSize: 11.5, color: C.text1, margin: 0, valign: 'top', isTextBox: true, objectName: 'point-body' });
  s.addNotes('브라우저와 Keycloak, 서비스 A, 서비스 B로 구성됩니다. 세 서버는 sso.localhost, app-a.localhost, app-b.localhost처럼 서로 다른 호스트명을 써서 쿠키가 공유되지 않습니다. 실선은 브라우저를 거치는 리다이렉트, 점선은 서비스가 Keycloak과 직접 통신하는 백채널입니다.');
}

// =================================================================== 4. 구현 환경
{
  const s = contentSlide('시스템 구성 · 환경', '구현 환경');
  const rows = [
    hdr(['구분', '사용 기술 / 버전']),
    ['개발 환경', 'Windows 11 + WSL2 Ubuntu 24.04'],
    ['컨테이너', 'Docker 29.9 · Docker Compose v5'],
    ['인증 서버 (IdP)', 'Keycloak 26.4 (start-dev, realm 자동 import)'],
    ['웹 서비스 A · B', 'Node.js 20 · Express 4 · express-session'],
    ['토큰 검증', 'jose 5 (JWT 서명 · JWKS 공개키 검증)'],
    ['암호 기능', 'Node.js crypto 모듈 (AES-GCM · HKDF · Ed25519)'],
    ['검증 · 캡처', 'Playwright 1.65 (Chromium 자동 조작)'],
    ['발표자료', 'pptxgenjs (캡처·검증 결과로 자동 생성)'],
  ].map((r, i) => (i === 0 ? r : r.map((c, j) => ({ text: c, options: { bold: j === 0, color: j === 0 ? C.text2 : C.text1, fill: { color: i % 2 ? C.background1 : C.background2 } } }))));
  s.addTable(rows, { x: 0.5, y: 1.45, w: 6.6, colW: [1.9, 4.7], fontSize: 13.5, border: tableBorder, rowH: 0.6, valign: 'middle', margin: [0.04, 0.12, 0.04, 0.12], objectName: 'env-table' });
  // 프로젝트 구조
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: 7.45, y: 1.45, w: 5.38, h: 4.35, rectRadius: 0.08, fill: { color: C.text2 }, line: { type: 'none' }, objectName: 'tree-bg' });
  const tree = [
    'keycloak-sso-lab/',
    '├─ docker-compose.yml',
    '├─ keycloak/realm-sso-lab.json',
    '├─ services/',
    '│  ├─ shared/  oidc.js · app.js · ui.js',
    '│  ├─ service-a/  server.js',
    '│  │             vault-crypto.js',
    '│  └─ service-b/  server.js',
    '│                sign-crypto.js',
    '├─ capture/capture.mjs',
    '└─ presentation/build-deck.js',
  ].join('\n');
  s.addText('프로젝트 구조', { x: 7.7, y: 1.6, w: 4.9, h: 0.35, fontSize: 13, bold: true, color: 'FCD34D', margin: 0, isTextBox: true, objectName: 'tree-title' });
  s.addText(tree, { x: 7.7, y: 2.05, w: 4.95, h: 3.6, fontFace: MONO, fontSize: 13.5, color: C.background1, margin: 0, valign: 'top', isTextBox: true, objectName: 'tree' });
  card(s, { x: 7.45, y: 5.98, w: 5.38, h: 0.87 });
  s.addText([{ text: '실행  ', options: { bold: true, color: C.text2 } }, { text: 'docker compose up -d --build', options: { fontFace: MONO, color: C.text1 } }],
    { x: 7.65, y: 5.98, w: 5.0, h: 0.87, fontSize: 14, valign: 'middle', margin: 0, isTextBox: true, objectName: 'run-cmd' });
  s.addNotes('WSL2 우분투 위에서 Docker Compose로 Keycloak과 두 서비스를 함께 띄웁니다. 서비스는 Node.js Express로 만들었고, 외부 OIDC 라이브러리 대신 jose로 토큰 서명만 검증하도록 구현해 인증 흐름이 코드에 그대로 드러나게 했습니다. 명령 한 줄로 전체 환경이 재현됩니다.');
}

// =================================================================== 5. Keycloak 설정
{
  const s = contentSlide('시스템 구성 · 환경', 'Keycloak 설정');
  const rows = [
    hdr(['항목', '설정 값 (realm-sso-lab.json 으로 자동 import)']),
    ['Realm', 'sso-lab · 로그인 화면 한국어 · SSO 세션 유휴 30분'],
    ['Client', 'service-a, service-b · Confidential (client_secret)'],
    ['인증 Flow', 'Standard flow (Authorization Code) 만 허용'],
    ['PKCE', 'S256 필수 (pkce.code.challenge.method)'],
    ['Redirect URI', 'http://app-a.localhost:3001/callback\nhttp://app-b.localhost:3002/callback'],
    ['Backchannel logout', 'http://service-a:3001/backchannel-logout\nhttp://service-b:3002/backchannel-logout'],
    ['사용자', 'alice, bob (테스트 계정)'],
  ].map((r, i) => (i === 0 ? r : r.map((c, j) => ({ text: c, options: { bold: j === 0, color: j === 0 ? C.text2 : C.text1, fill: { color: i % 2 ? C.background1 : C.background2 } } }))));
  s.addTable(rows, { x: 0.5, y: 1.45, w: 6.9, colW: [1.95, 4.95], fontSize: 12.5, border: tableBorder, rowH: [0.5, 0.55, 0.55, 0.55, 0.55, 0.8, 0.8, 0.55], valign: 'middle', margin: [0.05, 0.12, 0.05, 0.12], objectName: 'kc-table' });
  shot(s, '17b_kc_client_a_capability.png', { x: 7.7, y: 1.45, w: 5.13, h: 3.9 }, { caption: 'service-a: Client authentication ON · Standard flow · PKCE S256', capH: 0.45 });
  card(s, { x: 7.7, y: 5.5, w: 5.13, h: 1.35 });
  s.addText([
    { text: 'Hostname 설정 (docker-compose.yml)', options: { bold: true, color: C.text2, fontSize: 12.5, breakLine: true } },
    { text: 'KC_HOSTNAME=http://sso.localhost:8080', options: { fontFace: MONO, fontSize: 11.5, breakLine: true } },
    { text: '→ 토큰 iss 고정, 브라우저용 공개 주소', options: { fontSize: 11.5, breakLine: true } },
    { text: 'KC_HOSTNAME_BACKCHANNEL_DYNAMIC=true', options: { fontFace: MONO, fontSize: 11.5, breakLine: true } },
    { text: '→ 서비스는 내부 주소 keycloak:8080 으로 토큰 교환', options: { fontSize: 11.5 } },
  ], { x: 7.9, y: 5.55, w: 4.8, h: 1.25, color: C.text1, valign: 'middle', margin: 0, isTextBox: true, objectName: 'hostname-card' });
  s.addNotes('Keycloak 설정은 realm JSON 파일로 만들어 컨테이너 기동 시 자동으로 가져오게 했습니다. 두 서비스는 각각 별도의 Confidential Client로 등록했고, Authorization Code 방식만 허용하고 PKCE S256을 강제했습니다. 로그아웃 전파를 위해 백채널 로그아웃 URL도 등록했습니다.');
}

// =================================================================== 6. Keycloak 설정 화면
{
  const s = contentSlide('시스템 구성 · 환경', 'Keycloak 관리 콘솔 설정 화면');
  shot(s, '16_kc_clients.png', { x: 0.5, y: 1.5, w: 6.0, h: 4.5 }, { caption: 'sso-lab realm 의 클라이언트 목록 — service-a, service-b 등록', badge: 1, capH: 0.45 });
  shot(s, '18_kc_client_a_logout.png', { x: 6.83, y: 1.5, w: 6.0, h: 4.5 }, { caption: 'service-a 로그아웃 설정 — Backchannel logout URL · session required ON', badge: 2, capH: 0.45 });
  const keys = [['Client authentication', 'ON (Confidential)'], ['Authentication flow', 'Standard flow 만'], ['PKCE Method', 'S256'], ['Front-channel logout', 'OFF → Backchannel']];
  const kw = (12.33 - 0.3 * 3) / 4;
  keys.forEach(([k, v], i) => {
    const x = 0.5 + i * (kw + 0.3);
    card(s, { x, y: 6.05, w: kw, h: 0.8 });
    s.addText([{ text: k, options: { fontSize: 11, color: C.accent6, breakLine: true } }, { text: v, options: { fontSize: 13.5, bold: true, color: C.text2 } }],
      { x: x + 0.15, y: 6.05, w: kw - 0.3, h: 0.8, valign: 'middle', margin: 0, isTextBox: true, objectName: oname('kc-key') });
  });
  s.addNotes('실제 관리 콘솔 화면입니다. 왼쪽은 sso-lab 렐름에 등록된 두 클라이언트, 오른쪽은 서비스 A의 로그아웃 설정으로, 프론트채널 대신 백채널 로그아웃 URL을 사용하도록 했습니다.');
}

// =================================================================== 7. 서비스 A 화면
pres.addSection({ title: '웹 서비스 구현' });
function serviceSlide(title, shots, chips, color, notes) {
  const s = contentSlide('웹 서비스 구현', title);
  shot(s, shots[0][0], { x: 0.5, y: 1.45, w: 6.0, h: 4.4 }, { caption: shots[0][1], capH: 0.42, badge: 1, badgeColor: color });
  shot(s, shots[1][0], { x: 6.83, y: 1.45, w: 6.0, h: 4.4 }, { caption: shots[1][1], capH: 0.42, badge: 2, badgeColor: color });
  const w = (12.33 - 0.3 * (chips.length - 1)) / chips.length;
  chips.forEach(([t, d], i) => {
    const x = 0.5 + i * (w + 0.3);
    card(s, { x, y: 6.0, w, h: 0.85 });
    s.addText([{ text: t, options: { bold: true, color, breakLine: true } }, { text: d, options: { color: C.text1 } }],
      { x: x + 0.15, y: 6.0, w: w - 0.3, h: 0.85, fontSize: 11.5, valign: 'middle', margin: 0, isTextBox: true, objectName: oname('chip') });
  });
  s.addNotes(notes);
  return s;
}
serviceSlide('웹 서비스 A · CryptoVault (암호화 메모 금고)',
  [['01_a_landing.png', '비로그인 첫 화면 — Keycloak 계정으로 로그인 버튼'], ['07_a_note_detail.png', '메모 상세 — 디스크 저장 레코드(암호문)와 복호화 결과']],
  [['암호화 저장', '본문을 AES-256-GCM 암호문으로만 저장'], ['사용자별 키', 'HKDF-SHA256 으로 사용자마다 다른 키 파생'], ['변조 탐지', 'GCM 인증 태그 · AAD 로 위변조 거부'], ['토큰 인스펙터', 'ID 토큰 JWT 와 RS256 검증 결과 표시']],
  C.accent1,
  '서비스 A CryptoVault는 개인 비밀 메모 금고입니다. 메모 본문은 서버 디스크에 평문이 아니라 AES-256-GCM 암호문으로만 저장됩니다. 사용자별 암호 키는 마스터 키와 사용자 salt, Keycloak 사용자 ID로부터 HKDF로 파생하므로 사용자끼리 키가 섞이지 않습니다. 오른쪽 화면처럼 저장된 암호문과 복호화 결과를 함께 보여 줍니다.');

// =================================================================== 8. 서비스 B 화면
serviceSlide('웹 서비스 B · SignDesk (전자서명 문서)',
  [['02_b_landing.png', '비로그인 첫 화면 — 서비스 A 와 같은 Keycloak 으로 로그인'], ['13_b_doc_signed.png', '서명 완료 문서 — canonical payload 와 Ed25519 서명값']],
  [['서명 키 발급', '최초 로그인 시 사용자별 Ed25519 키쌍'], ['개인키 보호', '개인키는 AES-256-GCM 으로 래핑 보관'], ['문서 서명', 'SHA-256 해시 + 서명자 + 시각을 서명'], ['공개 검증', '누구나 공개키로 위변조 여부 검증']],
  C.accent2,
  '서비스 B SignDesk는 전자결재처럼 문서에 전자서명을 하는 서비스입니다. 처음 로그인하면 사용자별 Ed25519 키쌍이 만들어지고, 개인키는 서버 키로 감싸서 보관합니다. 문서 본문의 SHA-256 해시와 서명자, 서명 시각을 하나로 묶어 서명하기 때문에 어느 하나만 바뀌어도 검증에 실패합니다.');

// =================================================================== 9. 암호학 기술
{
  const s = contentSlide('웹 서비스 구현', '가점 #2 · 적용한 암호학 기술');
  const rows = [
    hdr(['암호 기술', '적용 위치', '목적']),
    ['AES-256-GCM (AEAD)', 'A: 메모 본문 암호화 · B: 서명 개인키 래핑', '기밀성 + 무결성 (인증 태그)'],
    ['HKDF-SHA256', 'A: 사용자별 데이터 키 파생 (salt · sub 바인딩)', '사용자 간 키 분리'],
    ['Ed25519 전자서명', 'B: 문서 서명 · 공개키 검증', '작성자 인증 · 무결성 · 부인 방지'],
    ['SHA-256', 'B: 문서 지문 · 공개키 지문 · PKCE code_challenge', '변경 탐지 · 식별'],
    ['RS256 JWT 서명 검증', 'A·B: ID / Access / logout 토큰 (Keycloak JWKS)', '토큰 위조 방지'],
    ['PKCE(S256) · state · nonce', 'A·B: OIDC 로그인 요청', '코드 탈취 · CSRF · 재전송 방지'],
    ['HMAC-SHA256', 'A·B: 세션 쿠키 서명 (express-session)', '쿠키 위조 방지'],
  ].map((r, i) => (i === 0 ? r : r.map((c, j) => ({ text: c, options: { bold: j === 0, color: j === 0 ? C.text2 : C.text1, fill: { color: i % 2 ? C.background1 : C.background2 } } }))));
  s.addTable(rows, { x: 0.5, y: 1.45, w: 12.33, colW: [3.0, 5.8, 3.53], fontSize: 13, border: tableBorder, rowH: 0.56, valign: 'middle', margin: [0.04, 0.12, 0.04, 0.12], objectName: 'crypto-table' });
  card(s, { x: 0.5, y: 6.15, w: 12.33, h: 0.7, fill: 'FEF3C7' });
  s.addText([{ text: '외부 암호 라이브러리 없이 ', options: {} }, { text: 'Node.js 표준 crypto 모듈', options: { bold: true } }, { text: '로 구현 — 키 자체는 화면에 노출하지 않고 SHA-256 지문만 표시', options: {} }],
    { x: 0.75, y: 6.15, w: 11.9, h: 0.7, fontSize: 13, color: C.text1, valign: 'middle', margin: 0, isTextBox: true, objectName: 'crypto-note' });
  s.addNotes('가점 항목인 암호학 기술은 서비스 기능과 인증 과정 양쪽에 적용했습니다. 기능 쪽에서는 AES-256-GCM, HKDF, Ed25519, SHA-256을 사용했고, 인증 쪽에서는 Keycloak이 RS256으로 서명한 토큰을 공개키로 검증하고, PKCE와 state, nonce로 로그인 요청을 보호했습니다.');
}

// =================================================================== 10. 암호 기능 검증
{
  const s = contentSlide('웹 서비스 구현', '암호 기능 검증 — 위변조 탐지');
  shot(s, '08_a_tamper.png', { x: 0.5, y: 1.45, w: 6.0, h: 4.55 }, { caption: '서비스 A: ① 암호문 1비트 변조 ② 다른 메모로 이동(AAD 불일치) ③ 타 사용자 키 — 3건 모두 복호화 거부', capH: 0.75, badge: 'A', badgeColor: C.accent1 });
  shot(s, '15_b_verify_tampered.png', { x: 6.83, y: 1.45, w: 6.0, h: 4.55 }, { caption: '서비스 B: 금액 1,200,000원 → 9,200,000원 위조 — SHA-256 불일치, Ed25519 검증 false', capH: 0.75, badge: 'B', badgeColor: C.accent2 });
  card(s, { x: 0.5, y: 6.2, w: 12.33, h: 0.65, fill: 'DCFCE7' });
  s.addText('결과: 원본은 정상 복호화 · 서명 유효, 1비트 · 1글자 변경도 모두 탐지 (자동 검증 PASS)', { x: 0.75, y: 6.2, w: 11.9, h: 0.65, fontSize: 13, bold: true, color: C.accent5, valign: 'middle', margin: 0, isTextBox: true, objectName: 'crypto-result' });
  s.addNotes('암호 기능이 실제로 위변조를 막는지 시험했습니다. 서비스 A에서는 암호문을 1비트 바꾸거나 다른 메모로 옮기거나 다른 사용자 키로 풀려고 하면 GCM 인증 태그 검증에서 모두 거부됩니다. 서비스 B에서는 금액 한 글자만 바꿔도 해시가 달라져 서명 검증이 실패합니다.');
}

// =================================================================== 11. 서비스 A 로그인
pres.addSection({ title: 'SSO 동작 검증' });
{
  const s = contentSlide('SSO 동작 검증', '서비스 A 로그인 동작 확인');
  shot(s, '03_kc_login_from_a.png', { x: 0.5, y: 1.45, w: 6.0, h: 4.0 }, { caption: '서비스 A 접근 → Keycloak 로그인 화면으로 이동 (주소: sso.localhost)', capH: 0.45, badge: 1, badgeColor: C.accent1 });
  shot(s, '04_a_dashboard.png', { x: 6.83, y: 1.45, w: 6.0, h: 4.0 }, { caption: '로그인 완료 — "Keycloak 로그인 화면에서 직접 인증함", sid 발급', capH: 0.45, badge: 2, badgeColor: C.accent1 });
  const steps = [
    ['A /login', '세션 없음 → 302 리다이렉트'],
    ['Keycloak /auth', 'PKCE · state · nonce 포함 요청'],
    ['ID / PW 입력', 'SSO 세션 생성 → code 발급'],
    ['A /callback', 'code → 토큰 교환 · RS256 검증'],
  ];
  const w = 2.85;
  steps.forEach(([t, d], i) => {
    const x = 0.5 + i * (w + 0.31);
    card(s, { x, y: 5.95, w, h: 0.9 });
    s.addText([{ text: `${i + 1}. ${t}`, options: { bold: true, color: C.accent1, breakLine: true } }, { text: d, options: { color: C.text1 } }],
      { x: x + 0.15, y: 5.95, w: w - 0.3, h: 0.9, fontSize: 12, valign: 'middle', margin: 0, isTextBox: true, objectName: oname('stepA') });
    if (i < steps.length - 1) arrow(s, x + w + 0.03, 6.4, x + w + 0.28, 6.4, { color: HEX.mut, width: 1.5 });
  });
  s.addNotes('먼저 서비스 A에 접속하면 로컬 세션이 없으므로 Keycloak 로그인 화면으로 이동합니다. 주소창이 sso.localhost로 바뀐 것을 볼 수 있습니다. 아이디와 비밀번호를 입력하면 Keycloak에 SSO 세션이 생기고, 인가 코드를 받은 서비스 A가 토큰으로 교환해 로그인이 완료됩니다.');
}

// =================================================================== 12. 서비스 B SSO
{
  const s = contentSlide('SSO 동작 검증', '서비스 B SSO 동작 확인 — 추가 로그인 없음');
  shot(s, '10_b_dashboard_sso.png', { x: 0.5, y: 1.45, w: 7.1, h: 5.4 }, { caption: '서비스 A 대시보드에서 "서비스 B 로 이동" 클릭 → 비밀번호 입력 없이 바로 B 대시보드', capH: 0.45, badge: 'B', badgeColor: C.accent2, alignLeft: true });
  s.addText('실제 요청 흐름 (Playwright 기록)', { x: 7.95, y: 1.4, w: 4.88, h: 0.4, fontSize: 14, bold: true, color: C.text2, margin: 0, isTextBox: true, objectName: 'chain-title' });
  const chain = [
    ['302', 'app-b /dashboard', '로컬 세션 없음 → /login'],
    ['302', 'app-b /login', 'Keycloak /auth 로 리다이렉트'],
    ['302', 'sso /auth', 'KEYCLOAK_IDENTITY 쿠키 확인\n→ 로그인 화면 없이 code 발급'],
    ['302', 'app-b /callback', 'code → 토큰 교환 · 검증'],
    ['200', 'app-b /dashboard', 'SSO 로그인 완료'],
  ];
  chain.forEach(([st, u, d], i) => {
    const y = 1.9 + i * 0.78;
    const hl = i === 2;
    card(s, { x: 7.95, y, w: 4.88, h: 0.68, fill: hl ? 'FEF3C7' : C.background2 });
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: 8.08, y: y + 0.17, w: 0.62, h: 0.34, rectRadius: 0.05, fill: { color: st === '200' ? C.accent5 : C.accent6 }, line: { type: 'none' }, objectName: oname('st') });
    s.addText(st, { x: 8.08, y: y + 0.17, w: 0.62, h: 0.34, fontSize: 11, bold: true, color: C.background1, align: 'center', valign: 'middle', margin: 0, isTextBox: true, objectName: oname('st-t') });
    s.addText([{ text: u, options: { bold: true, fontFace: MONO, color: C.text2, breakLine: true } }, { text: d, options: { color: C.text1 } }],
      { x: 8.85, y, w: 3.9, h: 0.68, fontSize: 10.5, valign: 'middle', margin: 0, isTextBox: true, objectName: oname('chain') });
  });
  card(s, { x: 7.95, y: 5.85, w: 4.88, h: 1.0, fill: 'DCFCE7' });
  s.addText([{ text: '로그인 화면 0회 · 비밀번호 입력 0회', options: { bold: true, fontSize: 14, color: C.accent5, breakLine: true } }, { text: `302 리다이렉트 4번으로 인증 완료 · acr = ${R.values.acrB ?? '0'} (SSO 쿠키 인증)`, options: { fontSize: 11.5, color: C.text1 } }],
    { x: 8.15, y: 5.85, w: 4.5, h: 1.0, valign: 'middle', margin: 0, isTextBox: true, objectName: 'sso-result' });
  s.addNotes('이제 서비스 A에서 서비스 B로 이동합니다. 서비스 B에도 로컬 세션이 없어서 Keycloak으로 보내지지만, Keycloak은 브라우저의 KEYCLOAK_IDENTITY 쿠키로 이미 로그인된 사용자임을 확인하고 로그인 화면 없이 바로 인가 코드를 발급합니다. 그래서 사용자는 비밀번호를 다시 입력하지 않고 서비스 B 대시보드를 보게 됩니다. 화면 상단에 SSO 로그인이라고 표시됩니다.');
}

// =================================================================== 13. SSO 근거
{
  const s = contentSlide('SSO 동작 검증', 'SSO 근거 — 두 서비스가 하나의 Keycloak 세션을 공유');
  const v = R.values;
  const rows = [
    hdr(['항목', '서비스 A', '서비스 B', '비교']),
    ['Keycloak 세션 ID (sid)', v.sidA, v.sidB, v.sidA === v.sidB ? '동일' : '다름'],
    ['최초 인증 시각 (auth_time)', authTimeText(v.authTimeA), authTimeText(v.authTimeB), v.authTimeA === v.authTimeB ? '동일' : '다름'],
    ['인증 방식 (acr)', `${v.acrA} — 비밀번호 인증`, `${v.acrB} — SSO 쿠키 인증`, '재인증 없음'],
    ['토큰 대상 (aud)', 'service-a', 'service-b', '서비스별 별도 토큰'],
  ].map((r, i) => (i === 0 ? r : r.map((c, j) => ({ text: c, options: { bold: j === 0 || j === 3, fontFace: (i === 1 && (j === 1 || j === 2)) ? MONO : undefined, fontSize: (i === 1 && (j === 1 || j === 2)) ? 10.5 : 12.5, color: j === 3 ? C.accent5 : (j === 0 ? C.text2 : C.text1), fill: { color: i % 2 ? C.background1 : C.background2 } } }))));
  s.addTable(rows, { x: 0.5, y: 1.4, w: 12.33, colW: [2.75, 3.75, 3.75, 2.08], fontSize: 12.5, border: tableBorder, rowH: 0.46, valign: 'middle', margin: [0.04, 0.1, 0.04, 0.1], objectName: 'sso-table' });
  shot(s, '20b_kc_sessions_zoom.png', { x: 0.5, y: 4.25, w: 7.6, h: 2.6 }, { alignLeft: true });
  s.addText([{ text: 'Keycloak 관리 콘솔 · Sessions', options: { bold: true, fontSize: 14, color: C.text2, breakLine: true } },
    { text: 'alice 의 SSO 세션 1개에 클라이언트 service-a, service-b 가 함께 연결되어 있음', options: { fontSize: 13, color: C.text1, breakLine: true } },
    { text: '→ 서비스가 각자 로그인한 것이 아니라 Keycloak 세션 하나로 두 서비스가 인증됨', options: { fontSize: 13, bold: true, color: C.accent3 } }],
  { x: 8.45, y: 4.25, w: 4.38, h: 2.6, valign: 'top', margin: 0, paraSpaceAfter: 8, isTextBox: true, objectName: 'sess-text' });
  s.addNotes('SSO가 맞다는 근거를 두 가지로 확인했습니다. 첫째, 두 서비스가 받은 ID 토큰의 Keycloak 세션 ID와 최초 인증 시각이 완전히 같습니다. 또 Keycloak이 넣어 주는 acr 값이 서비스 A는 1(비밀번호 인증), 서비스 B는 0(SSO 쿠키 인증)으로, B에서는 재인증이 없었다는 것이 토큰에 기록됩니다. 토큰 자체는 서비스마다 따로 발급되지만 같은 세션에서 나온 것입니다. 둘째, Keycloak 관리 콘솔에서 alice의 세션 하나에 두 클라이언트가 함께 연결된 것을 볼 수 있습니다.');
}

// =================================================================== 14. 로그아웃 테스트
{
  const s = contentSlide('SSO 동작 검증', '로그아웃 테스트 — SSO 로그아웃 후 다시 인증 요구');
  const files = [
    ['23_a_global_logout.png', '서비스 A 에서 SSO 로그아웃 → Keycloak 세션 종료'],
    ['25_b_backchannel_log.png', '서비스 B 가 logout_token 수신 · RS256 검증 → 세션 파기'],
    ['24_b_requires_login.png', '서비스 B 재접속 → Keycloak 로그인 화면 (인증 필요)'],
  ];
  const w = 3.9;
  files.forEach(([f, cap], i) => {
    const x = 0.5 + i * (w + 0.315);
    shot(s, f, { x, y: 1.6, w, h: 3.5 }, { caption: cap, capH: 0.68, badge: i + 1, badgeColor: C.accent4 });
    if (i < 2) arrow(s, x + w + 0.04, 2.9, x + w + 0.28, 2.9, { color: HEX.mut, width: 2 });
  });
  card(s, { x: 0.5, y: 5.45, w: 12.33, h: 1.4 });
  s.addText('로그아웃 전파 흐름', { x: 0.75, y: 5.55, w: 4, h: 0.35, fontSize: 14, bold: true, color: C.text2, margin: 0, isTextBox: true, objectName: 'lo-title' });
  s.addText('A: POST /logout → 로컬 세션 삭제 → Keycloak /logout (id_token_hint)  ⟶  Keycloak: SSO 세션 종료 + 서비스 B 에 logout_token(JWT) 백채널 전송  ⟶  B: 서명 · iss · aud · events 검증 후 같은 sid 세션 파기  ⟶  B 접근 시 로그인 화면',
    { x: 0.75, y: 5.92, w: 11.9, h: 0.85, fontSize: 12, color: C.text1, valign: 'top', margin: 0, isTextBox: true, objectName: 'lo-body' });
  s.addNotes('서비스 A에서 SSO 로그아웃을 누르면 Keycloak 세션이 종료되고, Keycloak은 같은 세션에 연결된 서비스 B에 logout_token이라는 서명된 JWT를 서버 대 서버로 보냅니다. 서비스 B는 서명을 검증한 뒤 해당 세션을 파기하고, 이벤트 로그에 그 기록이 남습니다. 그 후 서비스 B에 접근하면 다시 Keycloak 로그인 화면이 나옵니다.');
}

// =================================================================== 15. 새 브라우저 세션
{
  const s = contentSlide('SSO 동작 검증', '새로운 브라우저 세션 테스트');
  shot(s, '27_browser1_b_logged_in.png', { x: 0.5, y: 1.45, w: 6.0, h: 4.4 }, { caption: '브라우저 1 (기존 세션): 서비스 B 로그인 유지 — alice', capH: 0.42, badge: 1, badgeColor: C.accent2 });
  shot(s, '28_browser2_b_requires_login.png', { x: 6.83, y: 1.45, w: 6.0, h: 4.4 }, { caption: '브라우저 2 (새 세션 · 쿠키 없음): 같은 서비스 B 접근 → 로그인 요구', capH: 0.42, badge: 2, badgeColor: C.accent4 });
  card(s, { x: 0.5, y: 6.0, w: 12.33, h: 0.85 });
  s.addText([{ text: '결과  ', options: { bold: true, color: C.text2 } },
    { text: 'SSO 상태는 브라우저의 Keycloak 쿠키에 묶여 있으므로 새 브라우저(시크릿 창)에서는 인증이 필요. 브라우저 2 에서 bob 으로 로그인하면 별도의 sid 가 생성되어 Keycloak 세션이 2개가 됨', options: { color: C.text1 } }],
  { x: 0.75, y: 6.0, w: 11.9, h: 0.85, fontSize: 12.5, valign: 'middle', margin: 0, isTextBox: true, objectName: 'newsess' });
  s.addNotes('이번에는 쿠키를 공유하지 않는 새로운 브라우저 세션을 만들어 같은 서비스 B에 접근했습니다. 왼쪽의 기존 브라우저는 로그인이 유지되지만, 오른쪽 새 브라우저는 Keycloak 쿠키가 없으므로 로그인 화면이 나옵니다. 즉 SSO는 사용자가 아니라 브라우저의 Keycloak 세션 단위로 동작합니다.');
}

// =================================================================== 16. 로컬 vs SSO 로그아웃
{
  const s = contentSlide('SSO 동작 검증', '추가 실험 — 로컬 로그아웃 vs SSO 로그아웃');
  shot(s, '21_a_local_logout.png', { x: 0.5, y: 1.45, w: 4.6, h: 3.6 }, { caption: '서비스 A 로컬 로그아웃 (a.sid 만 삭제)', capH: 0.42, badge: 1, badgeColor: C.accent3 });
  shot(s, '22_a_relogin_sso.png', { x: 0.5 + 4.6 + 0.3, y: 1.45, w: 4.6, h: 3.6 }, { caption: '재접속 → 비밀번호 없이 자동 로그인', capH: 0.42, badge: 2, badgeColor: C.accent3 });
  card(s, { x: 10.3, y: 1.45, w: 2.53, h: 3.6, fill: 'FEF3C7' });
  s.addText([{ text: '왜 다시 로그인될까?', options: { bold: true, fontSize: 13.5, color: C.text2, breakLine: true } },
    { text: '서비스의 세션만 지웠고 Keycloak SSO 세션은 그대로 남아 있기 때문. SSO 환경에서 진짜 로그아웃은 IdP 세션까지 끊어야 함', options: { fontSize: 12, color: C.text1 } }],
  { x: 10.45, y: 1.6, w: 2.25, h: 3.3, valign: 'top', margin: 0, paraSpaceAfter: 6, isTextBox: true, objectName: 'why' });
  const rows = [
    hdr(['구분', '로컬 로그아웃', 'SSO(전역) 로그아웃']),
    ['삭제 대상', '해당 서비스 세션 쿠키만', '서비스 세션 + Keycloak 세션 + 다른 서비스 세션'],
    ['재접속 시', '비밀번호 없이 자동 로그인', 'Keycloak 로그인 화면 (재인증)'],
    ['구현', 'POST /logout (scope=local)', 'RP-Initiated Logout + Back-Channel Logout'],
  ].map((r, i) => (i === 0 ? r : r.map((c, j) => ({ text: c, options: { bold: j === 0, color: j === 0 ? C.text2 : C.text1, fill: { color: i % 2 ? C.background1 : C.background2 } } }))));
  s.addTable(rows, { x: 0.5, y: 5.3, w: 12.33, colW: [1.8, 4.3, 6.23], fontSize: 12, border: tableBorder, rowH: 0.38, valign: 'middle', margin: [0.03, 0.1, 0.03, 0.1], objectName: 'logout-table' });
  s.addNotes('추가로 로컬 로그아웃과 SSO 로그아웃의 차이를 실험했습니다. 서비스 A의 세션만 지우는 로컬 로그아웃을 하면, 다시 접속했을 때 Keycloak 세션이 살아 있어서 비밀번호 없이 다시 로그인됩니다. 따라서 SSO 환경에서 완전한 로그아웃은 IdP 세션까지 종료하고 다른 서비스로 전파해야 한다는 점을 확인했습니다.');
}

// =================================================================== 17. 자동 검증 결과
{
  const checks = R.checks;
  const nPass = checks.filter((c) => c.pass).length;
  const s = contentSlide('SSO 동작 검증', `자동 검증 결과 (Playwright) — ${nPass} / ${checks.length} PASS`);
  const half = Math.ceil(checks.length / 2);
  const step = Math.min(0.53, 5.1 / half);
  [checks.slice(0, half), checks.slice(half)].forEach((col, ci) => {
    const x = 0.5 + ci * 6.32;
    col.forEach((c, i) => {
      const y = 1.4 + i * step;
      const h = step - 0.07;
      card(s, { x, y, w: 6.0, h, fill: i % 2 ? C.background1 : C.background2 });
      s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: x + 0.1, y: y + (h - 0.29) / 2, w: 0.62, h: 0.29, rectRadius: 0.05, fill: { color: c.pass ? C.accent5 : C.accent4 }, line: { type: 'none' }, objectName: oname('pass') });
      s.addText(c.pass ? 'PASS' : 'FAIL', { x: x + 0.1, y: y + (h - 0.29) / 2, w: 0.62, h: 0.29, fontSize: 9.5, bold: true, color: C.background1, align: 'center', valign: 'middle', margin: 0, isTextBox: true, objectName: oname('pass-t') });
      s.addText(`${ci * half + i + 1}. ${c.name}`, { x: x + 0.85, y, w: 5.05, h, fontSize: 11, color: C.text1, valign: 'middle', margin: 0, isTextBox: true, objectName: oname('check') });
    });
  });
  s.addText(`capture/capture.mjs 실행 결과 (capture/output/results.json) · ${new Date(R.startedAt).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', hour12: false })}`, { x: 0.5, y: 1.4 + half * step + 0.05, w: 12.33, h: 0.25, fontSize: 10, color: C.accent6, margin: 0, isTextBox: true, objectName: 'check-src' });
  s.addNotes('모든 검증은 Playwright 스크립트가 실제 Chromium 브라우저를 조작하면서 자동으로 판정했습니다. 로그인, SSO, 로그아웃, 새 브라우저 세션, 암호 기능까지 20개 항목이 모두 통과했고, 스크립트를 다시 실행하면 같은 결과와 캡처를 재현할 수 있습니다.');
}

// =================================================================== 18. 동작 원리 (시퀀스)
pres.addSection({ title: '동작 원리 · 마무리' });
{
  const s = contentSlide('동작 원리 · 마무리', 'SSO 동작 원리 — OIDC Authorization Code + PKCE');
  const lanes = [['브라우저', 1.45, C.text2], ['서비스 A', 4.75, C.accent1], ['Keycloak', 8.1, C.accent3], ['서비스 B', 11.55, C.accent2]];
  lanes.forEach(([n, cx, col]) => {
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: cx - 0.85, y: 1.3, w: 1.7, h: 0.45, rectRadius: 0.08, fill: { color: col }, line: { type: 'none' }, objectName: oname('lane') });
    s.addText(n, { x: cx - 0.85, y: 1.3, w: 1.7, h: 0.45, fontSize: 13, bold: true, color: C.background1, align: 'center', valign: 'middle', margin: 0, isTextBox: true, objectName: oname('lane-t') });
    s.addShape(pres.shapes.LINE, { x: cx, y: 1.75, w: 0, h: 5.15, line: { color: HEX.line, width: 1.25, dashType: 'dash' }, objectName: oname('lifeline') });
  });
  const X = { br: 1.45, a: 4.75, kc: 8.1, b: 11.55 };
  const msgs = [
    ['br', 'a', '① GET /dashboard (세션 없음)'],
    ['a', 'br', '② 302 → Keycloak /auth (PKCE · state · nonce)'],
    ['br', 'kc', '③ 로그인 화면에서 ID / PW 인증'],
    ['kc', 'br', '④ SSO 세션 쿠키 발급 + 302 → A /callback?code'],
    ['a', 'kc', '⑤ 백채널: code + verifier + secret → 토큰'],
    ['br', 'b', '⑥ 서비스 B 접근 → 302 → Keycloak /auth'],
    ['kc', 'br', '⑦ 쿠키로 기존 세션 확인 → 로그인 화면 생략, 302 → B /callback?code'],
    ['b', 'kc', '⑧ 백채널: code → 토큰 (같은 sid, acr=0)'],
  ];
  msgs.forEach(([f, t, label], i) => {
    const y = 2.25 + i * 0.585 + (i >= 5 ? 0.3 : 0);
    const sso = i >= 5;
    const back = label.includes('백채널');
    const color = sso ? '6D28D9' : (back ? 'B45309' : HEX.ink);
    arrow(s, X[f], y, X[t], y, { color, width: 1.75, dash: back ? 'dash' : undefined });
    const lx = Math.min(X[f], X[t]);
    const lw = Math.abs(X[t] - X[f]);
    const w = Math.min(Math.max(lw - 0.1, 4.2), 12.83 - lx - 0.05);
    s.addText(label, { x: lx + 0.05, y: y - 0.3, w, h: 0.28, fontSize: 11, color: sso ? C.accent2 : C.text1, bold: sso, margin: 0, valign: 'bottom', isTextBox: true, objectName: oname('msg') });
  });
  // SSO 구간 표시 (⑤ 와 ⑥ 사이)
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: 0.5, y: 4.74, w: 12.33, h: 0.3, rectRadius: 0.05, fill: { color: 'EDE9FE' }, line: { type: 'none' }, objectName: 'sso-band' });
  s.addText('이후 서비스 B 접근 = SSO 구간 (비밀번호 입력 없음)', { x: 0.65, y: 4.74, w: 8, h: 0.3, fontSize: 11, bold: true, color: C.accent2, valign: 'middle', margin: 0, isTextBox: true, objectName: 'sso-band-t' });
  s.addNotes('SSO가 동작하는 순서입니다. 처음 서비스 A에 접근하면 Keycloak으로 리다이렉트되고, 사용자가 로그인하면 Keycloak은 자기 도메인에 SSO 세션 쿠키를 남기고 인가 코드를 돌려줍니다. 서비스 A는 이 코드를 백채널로 토큰과 교환합니다. 그 다음 서비스 B에 접근하면 같은 Keycloak으로 리다이렉트되는데, 이때 브라우저가 SSO 세션 쿠키를 함께 보내므로 Keycloak은 로그인 화면을 생략하고 곧바로 코드를 발급합니다. 이것이 SSO의 핵심입니다.');
}

// =================================================================== 19. 원리 정리 + 소감
{
  const s = contentSlide('동작 원리 · 마무리', 'SSO 핵심 원리 정리 및 실습 소감');
  const pts = [
    ['중앙 인증 세션', 'Keycloak 이 자기 도메인 쿠키(KEYCLOAK_IDENTITY, HS512 서명)로 로그인 상태를 기억. 서비스끼리 쿠키를 공유하는 것이 아님', C.accent3],
    ['표준 프로토콜 · 서명 토큰', '각 서비스는 독립된 OIDC 클라이언트. Keycloak 이 RS256 으로 서명한 토큰을 JWKS 공개키로 검증하므로 비밀번호를 보관하지 않음', C.accent1],
    ['로그아웃 전파', 'RP-Initiated Logout 으로 IdP 세션 종료 → Back-Channel Logout(logout_token) 으로 같은 sid 의 다른 서비스 세션까지 파기', C.accent2],
  ];
  s.addText('핵심 원리', { x: 0.5, y: 1.4, w: 6.4, h: 0.4, fontSize: 16, bold: true, color: C.text2, margin: 0, isTextBox: true, objectName: 'p-title' });
  pts.forEach(([t, d, col], i) => {
    const y = 1.95 + i * 1.62;
    card(s, { x: 0.5, y, w: 6.4, h: 1.45 });
    badge(s, i + 1, 0.7, y + 0.2, col, 0.48);
    s.addText([{ text: t, options: { bold: true, fontSize: 14.5, color: C.text2, breakLine: true } }, { text: d, options: { fontSize: 12, color: C.text1 } }],
      { x: 1.35, y: y + 0.12, w: 5.4, h: 1.25, valign: 'top', margin: 0, paraSpaceAfter: 4, isTextBox: true, objectName: oname('pt') });
  });
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: 7.25, y: 1.4, w: 5.58, h: 5.45, rectRadius: 0.1, fill: { color: C.text2 }, line: { type: 'none' }, objectName: 'thought-bg' });
  s.addText('실습 소감', { x: 7.55, y: 1.6, w: 5.0, h: 0.4, fontSize: 16, bold: true, color: 'FCD34D', margin: 0, isTextBox: true, objectName: 'thought-title' });
  s.addText(bullets([
    'SSO 는 "쿠키 공유"가 아니라 IdP 세션 + 표준 리다이렉트 흐름이라는 점을, 서로 다른 호스트로 분리한 실험에서 직접 확인했다.',
    '라이브러리 없이 PKCE · state · nonce · 토큰 서명 검증을 구현하면서 각 값이 막는 공격(코드 탈취, CSRF, 재전송, 위조)을 이해했다.',
    '로컬 로그아웃만으로는 재로그인되는 현상을 보고, 백채널 로그아웃까지 갖춰야 완전한 SSO 로그아웃이 된다는 것을 배웠다.',
    '검증을 Playwright 로 자동화하니 결과를 재현 가능한 증거로 남길 수 있었다.',
  ], { space: 10 }), { x: 7.55, y: 2.1, w: 5.0, h: 4.6, fontSize: 12.5, color: C.background1, valign: 'top', margin: 0, isTextBox: true, objectName: 'thought-body' });
  s.addNotes('정리하면 SSO의 핵심은 세 가지입니다. Keycloak이 자기 도메인 쿠키로 중앙 세션을 유지하고, 각 서비스는 표준 OIDC로 서명된 토큰을 받아 검증하며, 로그아웃은 백채널로 전파됩니다. 실습을 통해 SSO가 단순한 쿠키 공유가 아니라는 점과, 로그아웃까지 설계해야 완전한 SSO가 된다는 점을 배웠습니다.');
}

// =================================================================== 20. 소스코드
{
  const s = pres.addSlide({ masterName: 'CLOSING_DARK', sectionTitle: '동작 원리 · 마무리' });
  s.addText('소스코드 및 실행 방법', { placeholder: 'title' });
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: 0.7, y: 1.75, w: 11.93, h: 1.35, rectRadius: 0.1, fill: { color: '13314F' }, line: { color: 'FCD34D', width: 1.5 }, objectName: 'repo-box' });
  s.addText('GitHub 저장소', { x: 1.0, y: 1.88, w: 6, h: 0.35, fontSize: 14, bold: true, color: 'FCD34D', margin: 0, isTextBox: true, objectName: 'repo-label' });
  s.addText([{ text: REPO, options: { hyperlink: { url: REPO, tooltip: 'GitHub 저장소 열기' } } }], { x: 1.0, y: 2.25, w: 11.4, h: 0.65, fontSize: 26, bold: true, color: C.background1, fontFace: MONO, margin: 0, valign: 'middle', isTextBox: true, objectName: 'repo-url' });
  const cmds = [
    '# 1) 실행 (Keycloak + 서비스 A/B)',
    'git clone ' + REPO + '.git',
    'cd keycloak-sso-lab && docker compose up -d --build',
    '',
    '# 2) 접속 — 테스트 계정 alice / Alice!2345',
    'http://app-a.localhost:3001   http://app-b.localhost:3002',
    '',
    '# 3) SSO 검증 자동화 + 캡처 재현',
    'bash scripts/capture.sh --fresh',
  ].join('\n');
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: 0.7, y: 3.35, w: 7.6, h: 3.4, rectRadius: 0.08, fill: { color: '06121F' }, line: { type: 'none' }, objectName: 'cmd-bg' });
  s.addText(cmds, { x: 0.95, y: 3.5, w: 7.2, h: 3.15, fontFace: MONO, fontSize: 12, color: 'E2E8F0', valign: 'top', margin: 0, isTextBox: true, objectName: 'cmds' });
  s.addText([
    { text: '구성 요소', options: { bold: true, color: 'FCD34D', fontSize: 14, breakLine: true } },
    { text: 'services/ — 서비스 A · B 와 공통 OIDC 모듈', options: { bullet: true, breakLine: true } },
    { text: 'keycloak/ — realm · 클라이언트 · 사용자 설정', options: { bullet: true, breakLine: true } },
    { text: 'capture/ — Playwright 검증 · 캡처 스크립트', options: { bullet: true, breakLine: true } },
    { text: 'presentation/ — 이 발표자료 생성 스크립트', options: { bullet: true, breakLine: true } },
    { text: ' ', options: { breakLine: true } },
    { text: '발표 영상 (YouTube)', options: { bold: true, color: 'FCD34D', fontSize: 14, breakLine: true } },
    { text: '[YouTube 링크 추가 예정]', options: {} },
  ], { x: 8.65, y: 3.4, w: 4.0, h: 3.35, fontSize: 12.5, color: C.background1, valign: 'top', margin: 0, paraSpaceAfter: 4, isTextBox: true, objectName: 'components' });
  s.addNotes('소스코드는 GitHub에 공개했습니다. 저장소를 내려받아 docker compose 명령 하나로 같은 환경을 실행할 수 있고, capture 스크립트를 실행하면 이 발표의 검증과 캡처를 그대로 재현할 수 있습니다. 감사합니다.');
}

(async () => {
  await pres.writeFile({ fileName: OUT });
  await applyTheme(OUT, THEME);
  console.log('written', OUT);
})();
