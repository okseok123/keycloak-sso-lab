// =====================================================================
// SignDesk 암호 모듈
//  - 사용자별 Ed25519 서명 키쌍 (최초 로그인 시 생성)
//  - 개인키 보관: PKCS#8 DER 을 AES-256-GCM 으로 래핑(KEK = KEY_WRAP_KEY, AAD = "signdesk-key|<sub>")
//  - 서명 대상(canonical payload):
//        SignDesk-v1\nsigner=<username>\nsignedAt=<ISO8601>\nsha256=<본문 SHA-256 hex>
//    → 본문 해시와 서명자·서명 시각을 함께 서명하여 어느 하나라도 바뀌면 검증 실패
//  - 공개키 지문: SHA-256(SPKI DER)
// =====================================================================
import crypto from 'node:crypto';

export const sha256hex = (s) => crypto.createHash('sha256').update(s, 'utf8').digest('hex');

export const canonicalPayload = ({ signer, signedAt, content }) =>
  `SignDesk-v1\nsigner=${signer}\nsignedAt=${signedAt}\nsha256=${sha256hex(content)}`;

export function createSignCrypto(kekHex) {
  const kek = Buffer.from(kekHex, 'hex');
  if (kek.length !== 32) throw new Error('KEY_WRAP_KEY 는 32바이트(64 hex) 여야 합니다');

  function wrap(sub, der) {
    const iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv('aes-256-gcm', kek, iv);
    c.setAAD(Buffer.from(`signdesk-key|${sub}`));
    const ct = Buffer.concat([c.update(der), c.final()]);
    return { alg: 'AES-256-GCM', iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), ct: ct.toString('base64') };
  }

  function unwrap(sub, w) {
    const d = crypto.createDecipheriv('aes-256-gcm', kek, Buffer.from(w.iv, 'base64'));
    d.setAAD(Buffer.from(`signdesk-key|${sub}`));
    d.setAuthTag(Buffer.from(w.tag, 'base64'));
    return Buffer.concat([d.update(Buffer.from(w.ct, 'base64')), d.final()]);
  }

  function generateKeyRecord(sub, username) {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
    const spki = publicKey.export({ type: 'spki', format: 'der' });
    return {
      username,
      alg: 'Ed25519',
      publicKeyPem: publicKey.export({ type: 'spki', format: 'pem' }),
      fingerprint: crypto.createHash('sha256').update(spki).digest('hex').match(/.{2}/g).slice(0, 16).join(':'),
      wrappedPrivateKey: wrap(sub, privateKey.export({ type: 'pkcs8', format: 'der' })),
      createdAt: new Date().toISOString(),
    };
  }

  function sign(sub, keyRec, payload) {
    const priv = crypto.createPrivateKey({ key: unwrap(sub, keyRec.wrappedPrivateKey), format: 'der', type: 'pkcs8' });
    return crypto.sign(null, Buffer.from(payload, 'utf8'), priv).toString('base64');
  }

  function verify(publicKeyPem, payload, signatureB64) {
    try {
      const sig = Buffer.from(signatureB64, 'base64');
      if (sig.length !== 64) return false; // Ed25519 서명은 항상 64바이트
      return crypto.verify(null, Buffer.from(payload, 'utf8'), publicKeyPem, sig);
    } catch {
      return false;
    }
  }

  return { generateKeyRecord, sign, verify };
}
