// =====================================================================
// 발표 영상 합성: 발표자료 슬라이드 + 브라우저 시연 녹화 + 자막
//  입력: ../presentation/qa/deck.pdf (scripts/build-deck.sh 가 만든 PDF)
//        output/work/demo-raw.mp4, output/work/demo-captions.json (record.mjs)
//  출력: output/Keycloak_SSO_발표영상.mp4 (자막 입힘), output/Keycloak_SSO_발표영상.srt (YouTube 업로드용)
// =====================================================================
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const OUT = path.resolve('output');
const WORK = path.join(OUT, 'work');
const PDF = path.resolve('../presentation/qa/deck.pdf');
const RESULTS = path.resolve('../capture/output/results.json');
const NAME = 'Keycloak_SSO_발표영상';
const W = 1920, H = 1080, BH = 950, FPS = 30;
const SW = 1688; // 슬라이드 폭 (16:9, 높이 950)
const BG = '0x0B1F33'; // 발표자료 표지와 같은 남색
const FADE = 0.35;

if (!fs.existsSync(PDF)) throw new Error(`${PDF} 가 없습니다. 먼저 scripts/build-deck.sh 로 발표자료를 빌드하세요.`);
const demo = JSON.parse(fs.readFileSync(path.join(WORK, 'demo-captions.json'), 'utf8'));
const results = fs.existsSync(RESULTS) ? JSON.parse(fs.readFileSync(RESULTS, 'utf8')) : null;
const nChecks = results ? results.checks.length : 0;
const nPass = results ? results.checks.filter((c) => c.pass).length : 0;
const readTime = (s) => Math.min(7, Math.max(2.6, 1.0 + [...s].length * 0.085));

// ------------------------------------------------------------------ 구성 (슬라이드 번호는 deck.pdf 페이지)
const intro = [
  { page: 1, tag: '발표 소개', caps: ['Keycloak 기반 SSO 구축 및 동작 검증 — 암호와인증 실습 발표입니다.', '서비스 A는 AES-256-GCM 암호화 메모(CryptoVault), 서비스 B는 Ed25519 전자서명 문서(SignDesk)입니다.'] },
  { page: 2, tag: '시스템 구성', caps: ['브라우저, Keycloak(IdP), 서비스 A·B로 구성되며 Docker Compose로 함께 실행합니다.', '세 서버는 서로 다른 호스트명을 써서 쿠키를 공유하지 않습니다. SSO는 오직 Keycloak 세션으로 성립합니다.', '실선은 브라우저를 거치는 리다이렉트, 점선은 서비스와 Keycloak이 직접 통신하는 백채널입니다.'] },
  { page: 3, tag: '구현 환경', caps: ['두 서비스는 Node.js Express로 만들고, jose 라이브러리로 토큰 서명을 직접 검증합니다.', 'docker compose 명령 한 줄로 Keycloak과 두 서비스 전체 환경이 재현됩니다.'] },
  { page: 4, tag: 'Keycloak 설정', caps: ['realm sso-lab을 JSON으로 정의해 Keycloak 기동 시 자동으로 가져옵니다.', '두 서비스는 각각 Confidential Client로, Authorization Code + PKCE(S256)만 허용하고 백채널 로그아웃 URL을 등록했습니다.'] },
  { page: 8, tag: '가점 · 암호학 기술', caps: ['가점 항목인 암호학 기술은 서비스 기능과 인증 과정 양쪽에 적용했습니다.', '기능: AES-256-GCM · HKDF · Ed25519 · SHA-256 / 인증: RS256 토큰 서명 검증 · PKCE · state · nonce'] },
];
const outro = [
  { page: 16, tag: '자동 검증 결과', caps: [`방금 시연한 시나리오를 Playwright 스크립트로도 자동 판정했고, ${nChecks}개 항목 중 ${nPass}개가 통과했습니다.`] },
  { page: 17, tag: 'SSO 동작 원리', caps: ['처음 서비스 A에 접근하면 Keycloak 로그인 후 SSO 세션 쿠키가 생기고, 서비스 A는 인가 코드를 토큰으로 교환합니다.', '서비스 B로 가면 브라우저가 이 쿠키를 함께 보내므로, Keycloak은 로그인 화면 없이 곧바로 인가 코드를 발급합니다.'] },
  { page: 18, tag: '정리 · 소감', caps: ['SSO의 핵심은 Keycloak 중앙 세션 쿠키, 서명된 토큰 검증, 백채널 로그아웃 전파입니다.', 'SSO는 단순한 쿠키 공유가 아니며, 로그아웃까지 설계해야 완전한 SSO가 된다는 점을 배웠습니다.'] },
  { page: 19, tag: '소스코드', hideYoutube: true, caps: ['소스코드는 GitHub에 공개했습니다. docker compose 한 줄로 같은 환경을 실행할 수 있습니다. 감사합니다.'] },
];

fs.mkdirSync(WORK, { recursive: true });
const sh = (cmd, args) => execFileSync(cmd, args, { stdio: ['ignore', 'pipe', 'inherit'] }).toString();

// ------------------------------------------------------------------ 1. 슬라이드 이미지 (PDF → PNG, 폭 1920)
for (const f of fs.readdirSync(WORK)) if (/^slide-\d+\.png$/.test(f)) fs.rmSync(path.join(WORK, f));
sh('pdftoppm', ['-png', '-r', '144', PDF, path.join(WORK, 'slide')]);
const slidePng = (n) => {
  const f = fs.readdirSync(WORK).find((x) => new RegExp(`^slide-0*${n}\\.png$`).test(x));
  if (!f) throw new Error(`슬라이드 ${n} 이미지가 없습니다`);
  return path.join(WORK, f);
};

// ------------------------------------------------------------------ 2. 시연 안내 카드
const steps = ['서비스 A 로그인', '서비스 A · AES-256-GCM', '서비스 B · SSO 확인', '서비스 B · Ed25519 전자서명', 'Keycloak 세션 확인', '로그아웃 테스트', '새 브라우저 세션'];
const cardPng = path.join(WORK, 'card-demo.png');
{
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: W, height: BH } });
  await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>
    body{margin:0;width:${W}px;height:${BH}px;background:#0B1F33;color:#fff;font-family:"Noto Sans CJK KR",sans-serif;display:flex;align-items:center;justify-content:center}
    .wrap{width:1400px}
    .k{display:inline-block;background:#D97706;color:#fff;font-weight:700;letter-spacing:.12em;padding:8px 18px;border-radius:8px;font-size:26px}
    h1{font-size:76px;margin:26px 0 12px}
    p{font-size:30px;color:#CBD5E1;margin:0 0 46px}
    ol{list-style:none;padding:0;margin:0;display:grid;grid-template-columns:1fr 1fr;gap:18px 40px}
    li{font-size:31px;background:rgba(255,255,255,.07);border-radius:12px;padding:16px 22px;display:flex;gap:18px;align-items:center}
    li b{display:inline-flex;width:46px;height:46px;border-radius:50%;background:#0F766E;align-items:center;justify-content:center;font-size:24px;flex:none}
    li:nth-child(n+3):nth-child(-n+4) b{background:#6D28D9}
    li:nth-child(5) b{background:#D97706}
    li:nth-child(n+6) b{background:#B91C1C}
  </style></head><body><div class="wrap"><span class="k">LIVE DEMO</span><h1>실제 브라우저 시연</h1>
  <p>Chromium 브라우저를 자동으로 조작하며 과제 요구사항을 순서대로 확인합니다</p>
  <ol>${steps.map((s, i) => `<li><b>${i + 1}</b>${s}</li>`).join('')}</ol></div></body></html>`);
  await page.screenshot({ path: cardPng });
  await browser.close();
}

// ------------------------------------------------------------------ 3. 타임라인 (구간 + 자막)
const segments = [];
const captions = [];
let t = 0;
const addStill = (img, tag, caps, opts = {}) => {
  let s = t + 0.5;
  for (const c of caps) {
    const d = readTime(c) + 0.3;
    captions.push({ start: s, end: s + d, text: c, tag });
    s += d;
  }
  const dur = s - t + 0.5;
  segments.push({ kind: opts.full ? 'card' : 'slide', img, dur, hideYoutube: !!opts.hideYoutube });
  t += dur;
};
for (const s of intro) addStill(slidePng(s.page), s.tag, s.caps);
addStill(cardPng, '라이브 시연', ['지금부터 실제 브라우저로 과제 요구사항을 순서대로 시연합니다.'], { full: true });
const demoFile = path.join(WORK, 'demo-raw.mp4');
const demoDur = Number(sh('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', demoFile]).trim());
for (const c of demo.caps) captions.push({ start: t + c.start, end: t + Math.min(c.end, demoDur), text: c.text, tag: c.tag });
segments.push({ kind: 'demo', file: demoFile, dur: demoDur });
t += demoDur;
for (const s of outro) addStill(slidePng(s.page), s.tag, s.caps, { hideYoutube: s.hideYoutube });
const total = t;

// ------------------------------------------------------------------ 4. 자막 파일 (ASS: 영상에 입힘 / SRT: 업로드용)
const ts = (x, sep) => {
  const ms = Math.round(x * 1000);
  const h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, s = Math.floor(ms / 1000) % 60, r = ms % 1000;
  return sep === ','
    ? `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(r).padStart(3, '0')}`
    : `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(Math.floor(r / 10)).padStart(2, '0')}`;
};
const assEsc = (s) => s.replace(/\\/g, '\\\\').replace(/\{/g, '(').replace(/\}/g, ')').replace(/\n/g, '\\N');
const tagText = (s) => assEsc(s).replace(/ · /g, '\\N');
const ass = [
  '[Script Info]', 'ScriptType: v4.00+', `PlayResX: ${W}`, `PlayResY: ${H}`, 'WrapStyle: 0', 'ScaledBorderAndShadow: yes', '',
  '[V4+ Styles]',
  'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
  'Style: Cap,Noto Sans CJK KR,36,&H00FFFFFF,&H000000FF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,5,320,320,0,1',
  'Style: Tag,Noto Sans CJK KR,26,&H004DD3FC,&H000000FF,&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,0,0,4,40,40,0,1',
  '', '[Events]', 'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
];
const yMid = BH + (H - BH) / 2;
for (const c of captions) {
  ass.push(`Dialogue: 0,${ts(c.start)},${ts(c.end)},Cap,,0,0,0,,{\\pos(${W / 2},${yMid})}${assEsc(c.text)}`);
}
// 구간 라벨: 같은 라벨이 이어지는 동안 하나로 표시
let cur = null;
for (const c of captions) {
  if (cur && cur.tag === c.tag && c.start - cur.end < 1.5) { cur.end = c.end; continue; }
  if (cur) ass.push(`Dialogue: 0,${ts(cur.start)},${ts(cur.end)},Tag,,0,0,0,,{\\pos(40,${yMid})}${tagText(cur.tag)}`);
  cur = { ...c };
}
if (cur) ass.push(`Dialogue: 0,${ts(cur.start)},${ts(cur.end)},Tag,,0,0,0,,{\\pos(40,${yMid})}${tagText(cur.tag)}`);
const assFile = path.join(WORK, 'captions.ass');
fs.writeFileSync(assFile, `${ass.join('\n')}\n`);
const srt = captions.map((c, i) => `${i + 1}\n${ts(c.start, ',')} --> ${ts(c.end, ',')}\n${c.text}\n`).join('\n');
fs.writeFileSync(path.join(OUT, `${NAME}.srt`), srt);

// ------------------------------------------------------------------ 5. ffmpeg 한 번에 합성 (구간 이어붙이기 + 자막 입히기 + 무음 오디오)
const inputs = [];
const filters = [];
segments.forEach((s, i) => {
  if (s.kind === 'demo') inputs.push('-i', s.file);
  else inputs.push('-loop', '1', '-framerate', String(FPS), '-t', s.dur.toFixed(3), '-i', s.img);
  const fit = s.kind === 'slide'
    // PDF 렌더링 가장자리에 생기는 1px 흰 줄을 잘라내고 축소
    ? `crop=iw-4:ih-2:0:0,scale=${SW}:${BH}:flags=lanczos,pad=${W}:${H}:${(W - SW) / 2}:0:color=${BG}`
    : `pad=${W}:${H}:0:0:color=${BG}`;
  // 마지막 슬라이드의 'YouTube 링크 추가 예정' 자리는 영상에서 가린다 (영상 자체가 그 링크이므로)
  const hide = s.hideYoutube ? `,drawbox=x=${(W - SW) / 2 + Math.round(SW * 8.55 / 13.333)}:y=${Math.round(BH * 5.22 / 7.5)}:w=${Math.round(SW * 4.3 / 13.333)}:h=${Math.round(BH * 0.8 / 7.5)}:color=${BG}:t=fill` : '';
  filters.push(`[${i}:v]${fit}${hide},setsar=1,fps=${FPS},format=yuv420p,fade=t=in:st=0:d=${FADE}:color=${BG},fade=t=out:st=${(s.dur - FADE).toFixed(3)}:d=${FADE}:color=${BG}[v${i}]`);
});
filters.push(`${segments.map((_, i) => `[v${i}]`).join('')}concat=n=${segments.length}:v=1:a=0[cat]`);
filters.push(`[cat]ass=${assFile}[out]`);
inputs.push('-f', 'lavfi', '-t', total.toFixed(3), '-i', 'anullsrc=r=48000:cl=stereo');
const outFile = path.join(OUT, `${NAME}.mp4`);
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-stats', ...inputs,
  '-filter_complex', filters.join(';'),
  '-map', '[out]', '-map', `${segments.length}:a`,
  '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p',
  '-c:a', 'aac', '-b:a', '96k', '-shortest', '-movflags', '+faststart', outFile], { stdio: 'inherit' });

// ------------------------------------------------------------------ 6. 타임라인 기록 (검수용)
const longCaps = captions.filter((c) => [...c.text].length > 80);
fs.writeFileSync(path.join(WORK, 'timeline.json'), JSON.stringify({ total, segments: segments.map((s) => ({ kind: s.kind, dur: +s.dur.toFixed(2) })), captions, longCaps }, null, 2));
console.log(`\n영상: ${outFile}\n길이: ${Math.floor(total / 60)}분 ${Math.round(total % 60)}초, 자막 ${captions.length}개${longCaps.length ? `, 긴 자막 ${longCaps.length}개 확인 필요` : ''}`);
