// 서버 사이드 렌더링용 HTML 레이아웃/유틸
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const json = (o) => JSON.stringify(o, null, 2);

export const fmtTime = (sec) => {
  if (!sec) return '-';
  const d = new Date(sec * 1000);
  return `${d.toLocaleString('ko-KR', { hourCycle: 'h23', timeZone: 'Asia/Seoul' })} <span class="muted small">(${sec})</span>`;
};

export const jwtParts = (jwt) => String(jwt).split('.');

export const httpErrorPage = (render, req, msg) =>
  render(req, '오류', `<section class="card error"><h2>요청 오류</h2><p>${esc(msg)}</p><a class="btn" href="/dashboard">대시보드로</a></section>`);

export function layout({ svc, title, user, body, active }) {
  const nav = [['/dashboard', '대시보드', 'dashboard'], ...svc.nav, ['/token', '토큰 인스펙터', 'token']];
  return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · ${esc(svc.name)} (Service ${svc.code})</title>
<style>${css(svc)}</style>
</head>
<body>
<header class="top">
  <a class="brand" href="/"><span class="logo">${svc.code}</span><span><b>${esc(svc.name)}</b><small>Service ${svc.code} · ${esc(svc.host)}</small></span></a>
  ${user ? `<nav>${nav.map(([h, l, k]) => `<a href="${h}" class="${k === active ? 'on' : ''}">${l}</a>`).join('')}</nav>` : '<nav></nav>'}
  <div class="who">${user
    ? `<span class="user">👤 <b>${esc(user.username)}</b></span>
       <form method="post" action="/logout" class="inline"><input type="hidden" name="scope" value="local"><button class="btn sm ghost" id="logout-local" title="이 서비스 세션만 삭제">로컬 로그아웃</button></form>
       <form method="post" action="/logout" class="inline"><input type="hidden" name="scope" value="global"><button class="btn sm danger" id="logout-global" title="Keycloak SSO 세션 종료">SSO 로그아웃</button></form>`
    : '<span class="user muted">로그인 필요</span>'}</div>
</header>
<main>${body}</main>
<footer>Keycloak SSO 실습 · ${esc(svc.name)} (Service ${svc.code}) · OIDC Authorization Code + PKCE</footer>
</body>
</html>`;
}

function css(svc) {
  return `
:root{--c:${svc.color};--c2:${svc.color2};--bg:#f5f7fb;--ink:#0f172a;--mut:#64748b;--line:#e2e8f0}
*{box-sizing:border-box}
body{margin:0;font-family:"Pretendard","Noto Sans KR","Malgun Gothic",system-ui,sans-serif;background:var(--bg);color:var(--ink);font-size:15px}
header.top{display:flex;align-items:center;gap:24px;padding:12px 28px;background:#fff;border-bottom:3px solid var(--c);position:sticky;top:0}
.brand{display:flex;gap:10px;align-items:center;text-decoration:none;color:var(--ink)}
.brand small{display:block;color:var(--mut);font-size:12px}
.logo{width:38px;height:38px;border-radius:10px;background:linear-gradient(135deg,var(--c),var(--c2));color:#fff;display:grid;place-items:center;font-weight:800;font-size:20px}
nav{display:flex;gap:4px;flex:1}
nav a{padding:8px 12px;border-radius:8px;text-decoration:none;color:#334155;font-weight:600}
nav a.on,nav a:hover{background:color-mix(in srgb,var(--c) 12%,#fff);color:var(--c)}
.who{display:flex;gap:8px;align-items:center}
form.inline{display:inline}
main{max-width:1180px;margin:24px auto;padding:0 24px}
footer{text-align:center;color:var(--mut);font-size:12px;padding:24px}
.card{background:#fff;border:1px solid var(--line);border-radius:14px;padding:18px 22px;margin-bottom:18px;box-shadow:0 1px 2px #0f172a0a}
.card h2{font-size:17px;margin:0 0 12px}
.card.error{border-color:#fecaca;background:#fff7f7}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:18px}
.hero{background:linear-gradient(135deg,var(--c),var(--c2));color:#fff;border-radius:18px;padding:36px 40px;margin-bottom:18px}
.hero h1{font-size:34px;margin:8px 0}
.hero .lead{font-size:17px;opacity:.95;max-width:820px}
.hero .muted{color:#ffffffcc}
.hero code{background:#ffffff26;padding:1px 6px;border-radius:5px}
.badge{display:inline-block;background:#ffffff2e;border:1px solid #ffffff55;border-radius:999px;padding:3px 12px;font-size:12px;font-weight:700;letter-spacing:.08em}
.features{margin:14px 0 22px;padding-left:20px;line-height:1.8}
.row{display:flex;gap:10px;flex-wrap:wrap;margin:10px 0}
.btn{display:inline-block;border:0;border-radius:10px;padding:10px 16px;font-weight:700;text-decoration:none;cursor:pointer;background:#e2e8f0;color:var(--ink);font-size:14px;font-family:inherit}
.btn.primary{background:var(--c);color:#fff}
.hero .btn.primary{background:#fff;color:var(--c)}
.btn.ghost{background:transparent;border:1.5px solid currentColor;color:inherit}
header .btn.ghost{color:#475569}
.btn.danger{background:#dc2626;color:#fff}
.btn.sm{padding:6px 10px;font-size:13px}
.muted{color:var(--mut)} .small{font-size:12.5px}
table.kv{width:100%;border-collapse:collapse}
table.kv th{text-align:left;color:var(--mut);font-weight:600;width:42%;padding:6px 0;vertical-align:top;font-size:13.5px}
table.kv td{padding:6px 0;word-break:break-all}
code,pre{font-family:"JetBrains Mono",Consolas,monospace;font-size:12.5px}
code{background:#f1f5f9;padding:1px 5px;border-radius:5px}
pre{background:#0f172a;color:#e2e8f0;padding:14px;border-radius:10px;overflow:auto;max-height:420px;white-space:pre-wrap;word-break:break-all}
.sso .sso-flag{font-weight:800;padding:10px 12px;border-radius:10px;margin-bottom:10px}
.sso.reused .sso-flag{background:#dcfce7;color:#166534}
.sso.fresh .sso-flag{background:#e0f2fe;color:#075985}
.tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:12px}
.tile{display:block;border:1px solid var(--line);border-radius:12px;padding:14px;text-decoration:none;color:var(--ink);background:#fafcff}
.tile:hover{border-color:var(--c)}
.tile b{display:block;color:var(--c);margin-bottom:4px}
.tile span{font-size:13px;color:var(--mut)}
.tile.other{background:color-mix(in srgb,var(--c2) 10%,#fff)}
table.log{width:100%;border-collapse:collapse;font-size:13px}
table.log th,table.log td{border-bottom:1px solid var(--line);padding:6px 8px;text-align:left}
.ev{font-family:Consolas,monospace;font-size:12px;padding:2px 7px;border-radius:6px;background:#f1f5f9}
.ev-SSO_LOGIN .ev{background:#dcfce7;color:#166534}
.ev-LOGIN .ev{background:#e0f2fe;color:#075985}
.ev-BACKCHANNEL_LOGOUT .ev,.ev-LOGOUT .ev{background:#fee2e2;color:#991b1b}
.ev-LOCAL_LOGOUT .ev{background:#fef3c7;color:#92400e}
.jwt{font-family:Consolas,monospace;font-size:12px;word-break:break-all;background:#0f172a;padding:14px;border-radius:10px;line-height:1.5}
.jwt .h{color:#fb7185}.jwt .p{color:#c084fc}.jwt .s{color:#38bdf8}
ul.checks{padding-left:4px;list-style:none;line-height:1.9;margin:0}
label{display:block;font-weight:700;font-size:13.5px;margin:10px 0 4px}
input[type=text],textarea{width:100%;padding:10px 12px;border:1px solid #cbd5e1;border-radius:10px;font:inherit;background:#fff}
textarea{min-height:110px;font-family:inherit}
.ok{background:#dcfce7;color:#166534;border-radius:10px;padding:12px 14px;font-weight:800}
.bad{background:#fee2e2;color:#991b1b;border-radius:10px;padding:12px 14px;font-weight:800}
.mono{font-family:Consolas,monospace;font-size:12.5px;word-break:break-all}
table.list{width:100%;border-collapse:collapse}
table.list th,table.list td{border-bottom:1px solid var(--line);padding:8px;text-align:left;font-size:14px}
.pill{display:inline-block;font-size:11.5px;padding:2px 8px;border-radius:999px;background:color-mix(in srgb,var(--c) 14%,#fff);color:var(--c);font-weight:700}
`;
}
