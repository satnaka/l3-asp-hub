const encoder = new TextEncoder();
const ITERATIONS = 100000;
const FORMAT = 'pbkdf2-sha256-hmac-v1';

export function base64url(bytes) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
function decode(value) {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error('Invalid encoded hash');
  return Uint8Array.from(atob(value.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
}
export function requirePepper(env) {
  const pepper = env?.AUTH_PEPPER;
  if (typeof pepper !== 'string' || pepper.length < 32) throw new Error('Authentication secret unavailable');
  return pepper;
}
async function pepperKey(pepper) {
  if (typeof pepper !== 'string' || pepper.length < 32) throw new Error('Authentication secret unavailable');
  return crypto.subtle.importKey('raw',encoder.encode(pepper),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
}
async function derive(password, salt) {
  const key = await crypto.subtle.importKey('raw',encoder.encode(password),'PBKDF2',false,['deriveBits']);
  // Workers WebCrypto limits PBKDF2 to 100,000 iterations. A separately stored
  // HMAC pepper protects the password verifier if the database is disclosed.
  return crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt,iterations:ITERATIONS},key,256);
}
export async function hashPassword(password, pepper) {
  if (typeof password !== 'string' || password.length < 12 || password.length > 128) throw new Error('Password must contain 12–128 characters');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const result = await crypto.subtle.sign('HMAC',await pepperKey(pepper),await derive(password,salt));
  return [FORMAT,ITERATIONS,base64url(salt),base64url(result)].join('$');
}
export async function verifyPassword(password, stored, pepper) {
  const parts = typeof stored === 'string' ? stored.split('$') : [];
  let salt = new Uint8Array(16), expected = new Uint8Array(32), valid = false;
  try {
    if (parts.length === 4 && parts[0] === FORMAT && parts[1] === String(ITERATIONS)) {
      salt = decode(parts[2]); expected = decode(parts[3]);
      valid = salt.length === 16 && expected.length === 32;
    }
  } catch { valid = false; }
  if (!valid) { salt = new Uint8Array(16); expected = new Uint8Array(32); }
  // Unknown users still incur the same password derivation. WebCrypto performs
  // the authenticator comparison; application code never compares secret text.
  const verified = await crypto.subtle.verify('HMAC',await pepperKey(pepper),expected,await derive(password,salt));
  return valid && verified;
}
export async function sha256(value) {
  return base64url(await crypto.subtle.digest('SHA-256',encoder.encode(value)));
}
export async function keyedHash(value, pepper) {
  return base64url(await crypto.subtle.sign('HMAC',await pepperKey(pepper),encoder.encode(value)));
}
