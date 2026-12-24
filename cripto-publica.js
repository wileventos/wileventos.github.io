// Tranca os dados do orçamento do cliente com a chave PÚBLICA da WIL EVENTOS.
// Só quem tem a chave privada (o computador e o app da Wil/Weligton, abertos com a frase-chave) consegue abrir.
// ECDH P-256 (chave efêmera) + HKDF-SHA256 + AES-256-GCM. Funciona no navegador e no Node (WebCrypto).
(function (global) {
  'use strict';
  var sub = function () { return (global.crypto && global.crypto.subtle) || require('crypto').webcrypto.subtle; };
  var rnd = function (n) { var c = global.crypto || require('crypto').webcrypto; return c.getRandomValues(new Uint8Array(n)); };
  var enc = new TextEncoder(), dec = new TextDecoder();
  function b64(u8) { u8 = new Uint8Array(u8); var s = ''; for (var i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]); return (global.btoa ? global.btoa(s) : Buffer.from(s, 'binary').toString('base64')); }
  function deB64(t) { var s = global.atob ? global.atob(t) : Buffer.from(t, 'base64').toString('binary'); var u = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }
  var INFO = enc.encode('WIL EVENTOS orcamento do site v1');
  async function chaveAes(privada, publica) {
    var bits = await sub().deriveBits({ name: 'ECDH', public: publica }, privada, 256);
    var base = await sub().importKey('raw', bits, 'HKDF', false, ['deriveKey']);
    return sub().deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: INFO }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function trancar(obj, jwkPublica) {
    var pub = await sub().importKey('jwk', jwkPublica, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
    var efemera = await sub().generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
    var k = await chaveAes(efemera.privateKey, pub);
    var iv = rnd(12);
    var dados = await sub().encrypt({ name: 'AES-GCM', iv: iv }, k, enc.encode(JSON.stringify(obj)));
    var epk = await sub().exportKey('jwk', efemera.publicKey);
    return b64(enc.encode(JSON.stringify({ v: 1, epk: { kty: epk.kty, crv: epk.crv, x: epk.x, y: epk.y }, iv: b64(iv), dados: b64(dados) })));
  }
  async function abrir(pacote, jwkPrivada) {
    var p = JSON.parse(dec.decode(deB64(pacote)));
    var priv = await sub().importKey('jwk', jwkPrivada, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
    var epk = await sub().importKey('jwk', p.epk, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
    var k = await chaveAes(priv, epk);
    return JSON.parse(dec.decode(await sub().decrypt({ name: 'AES-GCM', iv: deB64(p.iv) }, k, deB64(p.dados))));
  }
  // Código curto, sem letras que confundem (0/O, 1/I/L): 31^5 ≈ 28 milhões de combinações.
  var ALFA = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  function novoCodigo() { var r = rnd(5), s = ''; for (var i = 0; i < 5; i++) s += ALFA[r[i] % ALFA.length]; return 'WIL-' + s; }
  function normalizarCodigo(t) { var s = String(t || '').toUpperCase().replace(/[^0-9A-Z]/g, ''); if (s.indexOf('WIL') === 0) s = s.slice(3); s = s.replace(/O/g, '0').replace(/[IL]/g, '1'); return /^[2-9A-HJKMNP-Z]{5}$/.test(s) ? 'WIL-' + s : ''; }
  var api = { trancar: trancar, abrir: abrir, novoCodigo: novoCodigo, normalizarCodigo: normalizarCodigo };
  global.WilCriptoPublica = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
