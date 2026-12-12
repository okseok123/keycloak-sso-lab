// =====================================================================
// 서비스 A - CryptoVault : AES-256-GCM 으로 암호화되어 저장되는 개인 메모 금고
// 인증: Keycloak OIDC (shared/oidc.js)
// =====================================================================
import crypto from 'node:crypto';
import { loadConfig, createServiceApp, finalize } from '../shared/app.js';
import { jsonStore } from '../shared/store.js';
import { esc, httpErrorPage } from '../shared/ui.js';
import { createVaultCrypto, sha256hex } from './vault-crypto.js';

const cfg = loadConfig();
const svc = {
  code: 'A',
  name: 'CryptoVault',
  host: 'app-a.localhost:3001',
  color: '#0f766e',
  color2: '#0891b2',
  tagline: 'AES-256-GCM 으로 암호화되어 저장되는 나만의 비밀 메모 금고',
  features: [
    '메모 본문은 서버 디스크에 평문이 아닌 AES-256-GCM 암호문으로만 저장',
    '사용자별 암호 키를 HKDF-SHA256 으로 파생 (마스터 키 + 사용자 salt + Keycloak sub)',
    'GCM 인증 태그로 변조 탐지, AAD 로 사용자·메모 바인딩',
    'Keycloak SSO 로그인 — 서비스 B(SignDesk)와 하나의 로그인 공유',
  ],
  tiles: [
    { href: '/vault', title: '암호화 메모 금고', desc: '메모 작성 시 AES-256-GCM 으로 암호화하여 저장' },
    { href: '/vault/new', title: '새 메모 작성', desc: '평문 → 암호문 변환 과정 확인' },
  ],
  nav: [['/vault', '메모 금고', 'vault'], ['/vault/new', '새 메모', 'new']],
  otherCode: 'B',
  otherName: 'SignDesk',
  otherUrl: 'http://app-b.localhost:3002',
};

const vc = createVaultCrypto(process.env.VAULT_MASTER_KEY);
const db = jsonStore(cfg.dataDir, 'vault.json', { users: {} });

const app = createServiceApp({ svc, cfg });
const { requireAuth } = app.locals.oidc;
const render = app.locals.render;

const userRec = (sub) => {
  const users = db.get().users;
  if (!users[sub]) {
    users[sub] = { salt: vc.newSalt(), notes: [] };
    db.save();
  }
  return users[sub];
};

// 메모 목록
app.get('/vault', requireAuth, (req, res) => {
  const { sub } = req.session.user;
  const u = userRec(sub);
  res.send(render(req, '메모 금고', `
    <section class="card">
      <div class="row" style="justify-content:space-between;align-items:center">
        <h2 style="margin:0">🔐 내 암호화 메모 (${u.notes.length})</h2>
        <a class="btn primary" href="/vault/new">+ 새 메모</a>
      </div>
      <p class="muted small">사용자 키 지문 <code>${vc.keyFingerprint(sub, u.salt)}</code> · salt <code>${esc(u.salt)}</code> · 키 = HKDF-SHA256(마스터키, salt, "cryptovault/v1/${esc(sub)}")</p>
      ${u.notes.length ? `<table class="list"><thead><tr><th>제목</th><th>알고리즘</th><th>암호문(앞부분)</th><th>작성</th></tr></thead><tbody>
        ${u.notes.map((n) => `<tr><td><a href="/vault/${n.id}"><b>${esc(n.title)}</b></a></td><td><span class="pill">${n.enc.alg}</span></td><td class="mono">${esc(n.enc.ct.slice(0, 36))}…</td><td class="small muted">${esc(n.createdAt)}</td></tr>`).join('')}
      </tbody></table>` : '<p class="muted">아직 메모가 없습니다. 첫 메모를 작성해 보세요.</p>'}
    </section>`, 'vault'));
});

// 새 메모 작성 폼
app.get('/vault/new', requireAuth, (req, res) => {
  res.send(render(req, '새 메모', `
    <section class="card">
      <h2>새 비밀 메모</h2>
      <form method="post" action="/vault">
        <label for="title">제목 (목록 표시용, 평문)</label>
        <input type="text" id="title" name="title" maxlength="80" required placeholder="예) 서버 접속 정보">
        <label for="content">본문 (AES-256-GCM 으로 암호화되어 저장)</label>
        <textarea id="content" name="content" maxlength="4000" required placeholder="비밀 내용을 입력하세요"></textarea>
        <div class="row"><button class="btn primary" id="save-note">암호화하여 저장</button></div>
      </form>
    </section>`, 'new'));
});

// 메모 저장 (암호화)
app.post('/vault', requireAuth, (req, res) => {
  const { sub, username } = req.session.user;
  const title = String(req.body.title || '').trim().slice(0, 80);
  const content = String(req.body.content || '').slice(0, 4000);
  if (!title || !content) return res.status(400).send(httpErrorPage(render, req, '제목과 본문을 입력하세요'));
  const u = userRec(sub);
  const id = crypto.randomUUID();
  const enc = vc.encrypt({ sub, salt: u.salt, noteId: id, plaintext: content });
  u.notes.unshift({ id, title, enc, plainSha256: sha256hex(content), createdAt: new Date().toLocaleString('ko-KR', { hourCycle: 'h23', timeZone: 'Asia/Seoul' }) });
  db.save();
  app.locals.audit.add('NOTE_ENCRYPTED', username, `메모 "${title}" AES-256-GCM 암호화 저장 (${Buffer.from(enc.ct, 'base64').length} bytes)`);
  res.redirect(`/vault/${id}`);
});

const findNote = (req) => userRec(req.session.user.sub).notes.find((n) => n.id === req.params.id);

// 메모 상세: 저장 레코드(암호문) + 복호화 결과
app.get('/vault/:id', requireAuth, (req, res) => {
  const { sub } = req.session.user;
  const u = userRec(sub);
  const n = findNote(req);
  if (!n) return res.status(404).send(httpErrorPage(render, req, '메모를 찾을 수 없습니다'));
  let plain; let err;
  try { plain = vc.decrypt({ sub, salt: u.salt, noteId: n.id, enc: n.enc }); } catch (e) { err = e.message; }
  res.send(render(req, n.title, `
    <div class="grid2">
      <section class="card">
        <h2>💾 디스크에 저장된 레코드 (vault.json)</h2>
        <pre id="stored">${esc(JSON.stringify({ id: n.id, title: n.title, enc: n.enc }, null, 2))}</pre>
        <p class="muted small">본문은 암호문(ct)으로만 저장됩니다. IV 12바이트 · 인증태그 16바이트 · AAD = "sub|noteId"</p>
      </section>
      <section class="card">
        <h2>🔓 복호화 결과 — ${esc(n.title)}</h2>
        ${plain !== undefined
          ? `<div class="ok">✅ GCM 인증 태그 검증 성공 → 복호화 완료</div><pre id="plain">${esc(plain)}</pre>
             <p class="small muted">평문 SHA-256: <code>${esc(sha256hex(plain))}</code> ${sha256hex(plain) === n.plainSha256 ? '(저장 시점 해시와 일치)' : ''}</p>`
          : `<div class="bad">복호화 실패: ${esc(err)}</div>`}
        <form method="post" action="/vault/${n.id}/tamper" class="row">
          <button class="btn danger" id="tamper-btn">🧪 변조 공격 시뮬레이션 (암호문 1비트 변경)</button>
        </form>
        <form method="post" action="/vault/${n.id}/delete"><button class="btn sm ghost">삭제</button></form>
      </section>
    </div>`, 'vault'));
});

// 변조 탐지 시연: 암호문 1비트 / AAD 를 바꿔 복호화 시도 (저장 데이터는 변경하지 않음)
app.post('/vault/:id/tamper', requireAuth, (req, res) => {
  const { sub, username } = req.session.user;
  const u = userRec(sub);
  const n = findNote(req);
  if (!n) return res.status(404).send(httpErrorPage(render, req, '메모를 찾을 수 없습니다'));
  const ct = Buffer.from(n.enc.ct, 'base64');
  ct[0] ^= 0x01; // 첫 바이트의 최하위 비트 반전
  const tampered = { ...n.enc, ct: ct.toString('base64') };
  const tryDec = (args) => { try { vc.decrypt(args); return { ok: true }; } catch (e) { return { ok: false, msg: e.message }; } };
  const r1 = tryDec({ sub, salt: u.salt, noteId: n.id, enc: tampered });
  const r2 = tryDec({ sub, salt: u.salt, noteId: 'another-note-id', enc: n.enc });
  const r3 = tryDec({ sub: 'other-user-sub', salt: u.salt, noteId: n.id, enc: n.enc });
  app.locals.audit.add('TAMPER_DETECTED', username, `메모 "${n.title}" 변조 시뮬레이션 → GCM 태그 불일치로 복호화 거부`);
  const row = (label, r) => `<tr><td>${label}</td><td>${r.ok ? '<span class="ok">복호화됨(취약)</span>' : `<span class="bad">❌ 거부 — ${esc(r.msg)}</span>`}</td></tr>`;
  res.send(render(req, '변조 탐지', `
    <section class="card" id="tamper-result">
      <h2>🧪 변조 공격 시뮬레이션 결과 — ${esc(n.title)}</h2>
      <table class="kv">
        <tr><th>원본 암호문(앞 24자)</th><td class="mono">${esc(n.enc.ct.slice(0, 24))}…</td></tr>
        <tr><th>변조 암호문(앞 24자)</th><td class="mono">${esc(tampered.ct.slice(0, 24))}…</td></tr>
      </table>
      <table class="list" style="margin-top:12px"><thead><tr><th>공격 시나리오</th><th>결과</th></tr></thead><tbody>
        ${row('① 암호문 1비트 변경 (bit-flip)', r1)}
        ${row('② 암호문을 다른 메모로 옮겨 붙이기 (AAD noteId 불일치)', r2)}
        ${row('③ 다른 사용자 키로 복호화 시도 (HKDF 키 불일치)', r3)}
      </tbody></table>
      <p class="muted small">AES-GCM 은 암호화와 동시에 GHASH 기반 인증 태그를 만들어, 암호문·AAD 가 바뀌면 복호화 자체를 거부합니다 (AEAD).</p>
      <a class="btn" href="/vault/${n.id}">← 메모로 돌아가기</a>
    </section>`, 'vault'));
});

app.post('/vault/:id/delete', requireAuth, (req, res) => {
  const u = userRec(req.session.user.sub);
  u.notes = u.notes.filter((n) => n.id !== req.params.id);
  db.save();
  res.redirect('/vault');
});

finalize(app, svc);
app.listen(cfg.port, () => console.log(`[A] CryptoVault listening on ${cfg.port} (${cfg.baseUrl})`));
