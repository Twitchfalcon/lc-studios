// AES-256-GCM para os tokens guardados no banco. A chave vem de TOKEN_ENCRYPTION_KEY
// (secret da Edge Function), então um dump do banco sozinho não revela nenhum token.

const enc = new TextEncoder();
const dec = new TextDecoder();

function toB64(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}
function fromB64(b64: string): Uint8Array<ArrayBuffer> {
  const s = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(s.length));
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

const keyCache = new Map<string, Promise<CryptoKey>>();
function deriveKey(secret: string): Promise<CryptoKey> {
  if (!secret || secret.length < 32) {
    throw new Error('TOKEN_ENCRYPTION_KEY ausente ou curta (mínimo 32 caracteres).');
  }
  let k = keyCache.get(secret);
  if (!k) {
    k = crypto.subtle.digest('SHA-256', enc.encode('lc-studios-tokens-v1:' + secret))
      .then((raw) => crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']));
    keyCache.set(secret, k);
  }
  return k;
}

/** Formato: v1:<iv base64>:<cifra base64> */
export async function encryptSecret(plain: string | null, secret: string): Promise<string | null> {
  if (plain === null || plain === undefined || plain === '') return null;
  const key = await deriveKey(secret);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(plain));
  return `v1:${toB64(iv)}:${toB64(new Uint8Array(cipher))}`;
}

export async function decryptSecret(value: string | null, secret: string): Promise<string | null> {
  if (!value) return null;
  const parts = value.split(':');
  if (parts.length !== 3 || parts[0] !== 'v1') throw new Error('Token criptografado em formato desconhecido.');
  const key = await deriveKey(secret);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(parts[1]) }, key, fromB64(parts[2]));
  return dec.decode(plain);
}

export async function safeEqual(a: string | null | undefined, b: string | null | undefined): Promise<boolean> {
  if (!a || !b) return false;
  const [ha, hb] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(a)),
    crypto.subtle.digest('SHA-256', enc.encode(b)),
  ]);
  const x = new Uint8Array(ha);
  const y = new Uint8Array(hb);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}
