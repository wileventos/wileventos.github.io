// Mesmo formato do PC (app/cripto-campos.js): PBKDF2-SHA256 + AES-256-GCM, pacote base64 de JSON {v, iv, tag, dados}.
const enc = new TextEncoder(), dec = new TextDecoder();
const b64 = (u8) => btoa(String.fromCharCode(...new Uint8Array(u8)));
const deB64 = (s) => Uint8Array.from(atob(s), c => c.charCodeAt(0));

export async function derivarChaves(frase, saltB64, iteracoes) {
  const base = await crypto.subtle.importKey('raw', enc.encode(String(frase).trim().normalize('NFC')), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: deB64(saltB64), iterations: iteracoes }, base, 256);
  const aes = await crypto.subtle.importKey('raw', bits, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
  const hmac = await crypto.subtle.importKey('raw', bits, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const verificador = b64(await crypto.subtle.sign('HMAC', hmac, enc.encode('WIL EVENTOS campos')));
  return { aes, verificador };
}
export async function decifrar(pacote, chave) {
  const p = JSON.parse(atob(pacote));
  const dados = new Uint8Array([...deB64(p.dados), ...deB64(p.tag)]);
  return JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: deB64(p.iv) }, chave, dados)));
}
export async function cifrar(obj, chave) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const saida = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, chave, enc.encode(JSON.stringify(obj))));
  return btoa(JSON.stringify({ v: 1, iv: b64(iv), tag: b64(saida.slice(-16)), dados: b64(saida.slice(0, -16)) }));
}
// Guarda a chave (não exportável) no aparelho, para não pedir a frase toda vez.
function banco() { return new Promise((ok, erro) => { const r = indexedDB.open('wil-eventos', 1); r.onupgradeneeded = () => r.result.createObjectStore('chaves'); r.onsuccess = () => ok(r.result); r.onerror = () => erro(r.error); }); }
export async function guardarChave(chave) { const db = await banco(); await new Promise((ok, erro) => { const t = db.transaction('chaves', 'readwrite'); t.objectStore('chaves').put(chave, 'campos'); t.oncomplete = ok; t.onerror = () => erro(t.error); }); }
export async function lerChave() { const db = await banco(); return new Promise((ok) => { const r = db.transaction('chaves').objectStore('chaves').get('campos'); r.onsuccess = () => ok(r.result || null); r.onerror = () => ok(null); }); }
export async function apagarChave() { const db = await banco(); await new Promise((ok) => { const t = db.transaction('chaves', 'readwrite'); t.objectStore('chaves').delete('campos'); t.oncomplete = ok; t.onerror = ok; }); }
