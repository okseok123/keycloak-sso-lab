// =====================================================================
// CryptoVault 암호 모듈
//  - 사용자별 데이터 키:  K_user = HKDF-SHA256(IKM = 마스터키, salt = 사용자별 랜덤 16B, info = "cryptovault/v1/<sub>")
//  - 메모 암호화:        AES-256-GCM (96bit 랜덤 IV, 128bit 인증 태그)
//  - AAD(추가 인증 데이터): "<sub>|<noteId>"  → 암호문을 다른 사용자/다른 메모로 옮겨 붙이면 복호화 실패
//  - 무결성:             GCM 인증 태그가 1비트라도 변조된 암호문을 거부
// =====================================================================
import crypto from 'node:crypto';

export function createVaultCrypto(masterKeyHex) {
  const master = Buffer.from(masterKeyHex, 'hex');
  if (master.length !== 32) throw new Error('VAULT_MASTER_KEY 는 32바이트(64 hex) 여야 합니다');

  const deriveUserKey = (sub, saltB64) =>
    Buffer.from(crypto.hkdfSync('sha256', master, Buffer.from(saltB64, 'base64'), Buffer.from(`cryptovault/v1/${sub}`), 32));

  const newSalt = () => crypto.randomBytes(16).toString('base64');

  function encrypt({ sub, salt, noteId, plaintext }) {
    const key = deriveUserKey(sub, salt);
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(Buffer.from(`${sub}|${noteId}`));
    const ct = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    return {
      alg: 'AES-256-GCM',
      kdf: 'HKDF-SHA256',
      iv: iv.toString('base64'),
      tag: cipher.getAuthTag().toString('base64'),
      ct: ct.toString('base64'),
    };
  }

  function decrypt({ sub, salt, noteId, enc }) {
    const key = deriveUserKey(sub, salt);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(enc.iv, 'base64'));
    decipher.setAAD(Buffer.from(`${sub}|${noteId}`));
    decipher.setAuthTag(Buffer.from(enc.tag, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(enc.ct, 'base64')), decipher.final()]).toString('utf8');
  }

  // 키 자체는 노출하지 않고 식별용 지문(SHA-256 앞 16 hex)만 보여준다
  const keyFingerprint = (sub, salt) => crypto.createHash('sha256').update(deriveUserKey(sub, salt)).digest('hex').slice(0, 16);

  return { encrypt, decrypt, newSalt, keyFingerprint };
}

export const sha256hex = (s) => crypto.createHash('sha256').update(s, 'utf8').digest('hex');
