// =====================================================================
// 서비스 B - SignDesk : Ed25519 전자서명으로 문서의 작성자·무결성을 증명하는 서비스
// 인증: Keycloak OIDC (shared/oidc.js)
// =====================================================================
import crypto from 'node:crypto';
import { loadConfig, createServiceApp, finalize } from '../shared/app.js';
import { jsonStore } from '../shared/store.js';
import { esc, httpErrorPage } from '../shared/ui.js';
import { createSignCrypto, canonicalPayload, sha256hex } from './sign-crypto.js';

const cfg = loadConfig();
const svc = {
  code: 'B',
  name: 'SignDesk',
  host: 'app-b.localhost:3002',
  color: '#6d28d9',
  color2: '#db2777',
  tagline: 'Ed25519 전자서명으로 문서의 작성자와 무결성을 증명하는 전자결재 서비스',
  features: [
    '사용자별 Ed25519 서명 키쌍 자동 발급 (개인키는 AES-256-GCM 으로 래핑 보관)',
    '문서 본문 SHA-256 해시 + 서명자 + 서명 시각을 묶어 전자서명',
    '누구나 공개키로 서명 검증 — 한 글자만 바뀌어도 위변조 탐지',
    'Keycloak SSO 로그인 — 서비스 A(CryptoVault)와 하나의 로그인 공유',
  ],
  tiles: [
    { href: '/sign', title: '문서 전자서명', desc: '문서를 작성하고 Ed25519 로 서명' },
    { href: '/docs', title: '내 서명 문서함', desc: '서명된 문서와 서명값 확인' },
    { href: '/keys', title: '내 서명 키', desc: '공개키(PEM)·지문, 래핑된 개인키 확인' },
    { href: '/verify', title: '서명 검증', desc: '공개키로 문서 위변조 여부 검증 (로그인 불필요)' },
  ],
  nav: [['/sign', '전자서명', 'sign'], ['/docs', '문서함', 'docs'], ['/keys', '내 키', 'keys'], ['/verify', '서명 검증', 'verify']],
  otherCode: 'A',
  otherName: 'CryptoVault',
  otherUrl: 'http://app-a.localhost:3001',
};

const sc = createSignCrypto(process.env.KEY_WRAP_KEY);
const keyDb = jsonStore(cfg.dataDir, 'keys.json', { keys: {} });
const docDb = jsonStore(cfg.dataDir, 'docs.json', { docs: [] });

const app = createServiceApp({ svc, cfg });
const { requireAuth } = app.locals.oidc;
const render = app.locals.render;
const audit = app.locals.audit;

function myKey(user) {
  const keys = keyDb.get().keys;
  if (!keys[user.sub]) {
    keys[user.sub] = sc.generateKeyRecord(user.sub, user.username);
    keyDb.save();
    audit.add('KEY_GENERATED', user.username, `Ed25519 키쌍 생성 · 지문 ${keys[user.sub].fingerprint.slice(0, 23)}…`);
  }
  return keys[user.sub];
}
const keyByUsername = (username) => Object.values(keyDb.get().keys).find((k) => k.username === username);
const docById = (id) => docDb.get().docs.find((d) => d.id === id);

// 내 서명 키
app.get('/keys', requireAuth, (req, res) => {
  const k = myKey(req.session.user);
  res.send(render(req, '내 서명 키', `
    <div class="grid2">
      <section class="card">
        <h2>🔑 공개키 (누구에게나 공개)</h2>
        <table class="kv">
          <tr><th>알고리즘</th><td><span class="pill">${k.alg}</span> (Curve25519 기반 EdDSA, 서명 64바이트)</td></tr>
          <tr><th>소유자</th><td>${esc(k.username)}</td></tr>
          <tr><th>지문 SHA-256(SPKI)</th><td class="mono" id="fingerprint">${esc(k.fingerprint)}</td></tr>
          <tr><th>생성</th><td>${esc(k.createdAt)}</td></tr>
        </table>
        <pre id="pubkey">${esc(k.publicKeyPem)}</pre>
      </section>
      <section class="card">
        <h2>🔒 개인키 (서버에 래핑되어 보관)</h2>
        <p>개인키(PKCS#8)는 평문으로 저장하지 않고 서버 KEK 로 <b>AES-256-GCM 키 래핑</b>합니다. AAD 에 사용자 sub 를 넣어 다른 사용자 레코드로 옮기면 복호화되지 않습니다.</p>
        <pre>${esc(JSON.stringify(k.wrappedPrivateKey, null, 2))}</pre>
      </section>
    </div>`, 'keys'));
});

// 서명 작성
app.get('/sign', requireAuth, (req, res) => {
  const k = myKey(req.session.user);
  res.send(render(req, '전자서명', `
    <section class="card">
      <h2>✍️ 문서 전자서명</h2>
      <p class="muted small">서명자 <b>${esc(req.session.user.username)}</b> · 키 지문 <code>${esc(k.fingerprint.slice(0, 23))}…</code></p>
      <form method="post" action="/sign">
        <label for="title">문서 제목</label>
        <input type="text" id="title" name="title" maxlength="80" required placeholder="예) 2026년 장비 구매 품의서">
        <label for="content">문서 본문</label>
        <textarea id="content" name="content" maxlength="4000" required placeholder="서명할 문서 내용을 입력하세요"></textarea>
        <div class="row"><button class="btn primary" id="sign-btn">Ed25519 로 서명</button></div>
      </form>
    </section>`, 'sign'));
});

app.post('/sign', requireAuth, (req, res) => {
  const user = req.session.user;
  const title = String(req.body.title || '').trim().slice(0, 80);
  const content = String(req.body.content || '').replace(/\r\n/g, '\n').slice(0, 4000);
  if (!title || !content) return res.status(400).send(httpErrorPage(render, req, '제목과 본문을 입력하세요'));
  const k = myKey(user);
  const signedAt = new Date().toISOString();
  const payload = canonicalPayload({ signer: user.username, signedAt, content });
  const signature = sc.sign(user.sub, k, payload);
  const doc = { id: crypto.randomUUID(), ownerSub: user.sub, signer: user.username, title, content, sha256: sha256hex(content), signedAt, alg: 'Ed25519', signature };
  docDb.get().docs.unshift(doc);
  docDb.save();
  audit.add('DOC_SIGNED', user.username, `"${title}" Ed25519 서명 (SHA-256 ${doc.sha256.slice(0, 12)}…)`);
  res.redirect(`/docs/${doc.id}`);
});

// 문서함
app.get('/docs', requireAuth, (req, res) => {
  const docs = docDb.get().docs.filter((d) => d.ownerSub === req.session.user.sub);
  res.send(render(req, '문서함', `
    <section class="card">
      <div class="row" style="justify-content:space-between;align-items:center"><h2 style="margin:0">📁 내 서명 문서 (${docs.length})</h2><a class="btn primary" href="/sign">+ 새 서명</a></div>
      ${docs.length ? `<table class="list"><thead><tr><th>제목</th><th>SHA-256</th><th>서명(앞부분)</th><th>서명 시각</th></tr></thead><tbody>
        ${docs.map((d) => `<tr><td><a href="/docs/${d.id}"><b>${esc(d.title)}</b></a></td><td class="mono">${d.sha256.slice(0, 16)}…</td><td class="mono">${esc(d.signature.slice(0, 20))}…</td><td class="small muted">${esc(d.signedAt)}</td></tr>`).join('')}
      </tbody></table>` : '<p class="muted">서명한 문서가 없습니다.</p>'}
    </section>`, 'docs'));
});

// 문서 상세
app.get('/docs/:id', requireAuth, (req, res) => {
  const d = docById(req.params.id);
  if (!d || d.ownerSub !== req.session.user.sub) return res.status(404).send(httpErrorPage(render, req, '문서를 찾을 수 없습니다'));
  const k = keyByUsername(d.signer);
  const payload = canonicalPayload(d);
  const ok = sc.verify(k.publicKeyPem, payload, d.signature);
  res.send(render(req, d.title, `
    <div class="grid2">
      <section class="card">
        <h2>📄 ${esc(d.title)}</h2>
        <pre>${esc(d.content)}</pre>
        <table class="kv">
          <tr><th>서명자</th><td>${esc(d.signer)}</td></tr>
          <tr><th>서명 시각</th><td>${esc(d.signedAt)}</td></tr>
          <tr><th>본문 SHA-256</th><td class="mono">${d.sha256}</td></tr>
        </table>
      </section>
      <section class="card">
        <h2>🖋️ 전자서명</h2>
        ${ok ? '<div class="ok" id="sig-status">✅ 서명 유효 — 서명자 공개키로 검증 성공</div>' : '<div class="bad">❌ 서명 무효</div>'}
        <label>서명 대상(canonical payload)</label><pre>${esc(payload)}</pre>
        <label>Ed25519 서명값 (Base64, 64바이트)</label><div class="mono" id="signature">${esc(d.signature)}</div>
        <div class="row" style="margin-top:12px"><a class="btn primary" href="/verify?doc=${d.id}" id="open-verify">검증 페이지에서 위변조 테스트 →</a></div>
      </section>
    </div>`, 'docs'));
});

// 공개 서명 검증 (로그인 불필요)
const verifyForm = (v) => `
  <form method="post" action="/verify">
    <input type="hidden" name="doc" value="${esc(v.doc || '')}">
    <div class="grid2">
      <div><label for="signer">서명자 (username)</label><input type="text" id="signer" name="signer" value="${esc(v.signer || '')}" required></div>
      <div><label for="signedAt">서명 시각 (ISO 8601)</label><input type="text" id="signedAt" name="signedAt" value="${esc(v.signedAt || '')}" required></div>
    </div>
    <label for="content">문서 본문</label><textarea id="content" name="content" required>${esc(v.content || '')}</textarea>
    <label for="signature">서명값 (Base64)</label><input type="text" id="signature" name="signature" value="${esc(v.signature || '')}" required>
    <div class="row"><button class="btn primary" id="verify-btn">서명 검증</button></div>
  </form>`;

app.get('/verify', (req, res) => {
  const d = req.query.doc ? docById(String(req.query.doc)) : null;
  res.send(render(req, '서명 검증', `
    <section class="card">
      <h2>🔍 전자서명 검증</h2>
      <p class="muted small">서명자의 공개키로 서명을 검증합니다. 본문·서명자·서명 시각 중 하나라도 바뀌면 검증에 실패합니다.</p>
      ${verifyForm(d || {})}
    </section>`, 'verify'));
});

app.post('/verify', (req, res) => {
  const v = {
    doc: String(req.body.doc || ''),
    signer: String(req.body.signer || '').trim(),
    signedAt: String(req.body.signedAt || '').trim(),
    content: String(req.body.content || '').replace(/\r\n/g, '\n'),
    signature: String(req.body.signature || '').trim(),
  };
  const k = keyByUsername(v.signer);
  const payload = canonicalPayload(v);
  const ok = k ? sc.verify(k.publicKeyPem, payload, v.signature) : false;
  const original = v.doc ? docById(v.doc) : null;
  const hash = sha256hex(v.content);
  audit.add(ok ? 'SIG_VALID' : 'SIG_INVALID', v.signer || '-', ok ? '서명 검증 성공' : '서명 검증 실패 (위변조 또는 잘못된 서명)');
  res.send(render(req, '검증 결과', `
    <section class="card" id="verify-result">
      <h2>검증 결과</h2>
      ${ok ? '<div class="ok">✅ 유효한 서명입니다 — 문서가 서명 이후 변경되지 않았고, 서명자의 개인키로 서명되었습니다.</div>'
           : '<div class="bad">❌ 서명 검증 실패 — 문서가 위변조되었거나 서명자/서명값이 올바르지 않습니다.</div>'}
      <table class="kv" style="margin-top:12px">
        <tr><th>① 서명자 공개키 조회</th><td>${k ? `✅ ${esc(v.signer)} · 지문 <span class="mono">${esc(k.fingerprint.slice(0, 23))}…</span>` : '❌ 등록된 공개키 없음'}</td></tr>
        <tr><th>② 입력 본문 SHA-256</th><td class="mono">${hash}</td></tr>
        ${original ? `<tr><th>&nbsp;&nbsp;&nbsp;서명 당시 SHA-256</th><td class="mono">${original.sha256} ${original.sha256 === hash ? '✅ 일치' : '<b style="color:#b91c1c">❌ 불일치 (본문 변경됨)</b>'}</td></tr>` : ''}
        <tr><th>③ Ed25519 서명 검증</th><td>${ok ? '✅ Verify(공개키, payload, 서명) = true' : '❌ Verify(공개키, payload, 서명) = false'}</td></tr>
      </table>
      <label>검증한 payload</label><pre>${esc(payload)}</pre>
    </section>
    <section class="card"><h2>다시 검증</h2>${verifyForm(v)}</section>`, 'verify'));
});

finalize(app, svc);
app.listen(cfg.port, () => console.log(`[B] SignDesk listening on ${cfg.port} (${cfg.baseUrl})`));
