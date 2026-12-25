const tokenKey = 'decoration-voting-device';
const votedKey = 'decoration-voting-submitted';
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function read(key) {
  try { const value = localStorage.getItem(key); if (value) return value; } catch { /* use cookie */ }
  return document.cookie.split('; ').find(cookie => cookie.startsWith(`${key}=`))?.slice(key.length + 1);
}
function write(key, value) {
  try { localStorage.setItem(key, value); } catch { /* use cookie */ }
  document.cookie = `${key}=${value}; Path=/; Max-Age=31536000; SameSite=Lax${location.protocol === 'https:' ? '; Secure' : ''}`;
}
export function deviceToken() {
  let value = read(tokenKey);
  if (!uuidPattern.test(value || '')) {
    // getRandomValues works on HTTP LAN development URLs too.
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 15) | 64; bytes[8] = (bytes[8] & 63) | 128;
    const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
    value = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  write(tokenKey, value);
  return value;
}
export const alreadyVoted = token => read(votedKey) === token;
export const recordVote = token => write(votedKey, token);
export function clearVote() {
  try { localStorage.removeItem(votedKey); } catch { /* also clear cookie */ }
  document.cookie = `${votedKey}=; Path=/; Max-Age=0; SameSite=Lax${location.protocol === 'https:' ? '; Secure' : ''}`;
}
