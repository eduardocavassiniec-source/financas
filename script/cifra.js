/*
  Cifra dos avisos no celular.

  Até chegar ao celular, o aviso passa pelos servidores do Google (Android) ou da
  Apple (iPhone). As normas pedem duas coisas: que o texto vá cifrado com a chave
  que o próprio celular criou, para só ele conseguir ler (RFC 8291 e 8188), e que
  cada envio vá assinado, para provar que saiu deste script (RFC 8292). O Apps
  Script não tem pronta a curva P-256 nem o AES-GCM, então as contas estão aqui,
  em JavaScript puro, e os testes conferem cada uma com os exemplos das normas e
  com o Node.

  Bytes são listas de números de 0 a 255. Nada aqui guarda nem anota chave.
*/
var Cifra = (function () {
  'use strict';

  /* ------------------------------------------------------- textos e bytes */

  function utf8(s) {
    var b = [], t = encodeURIComponent(String(s));
    for (var i = 0; i < t.length; i++) {
      if (t.charAt(i) !== '%') { b.push(t.charCodeAt(i)); continue; }
      b.push(parseInt(t.substr(i + 1, 2), 16));
      i += 2;
    }
    return b;
  }

  var LETRAS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

  // Base64 no alfabeto dos endereços, sem o = do fim, como as normas pedem.
  function paraB64(b) {
    var s = '';
    for (var i = 0; i < b.length; i += 3) {
      var n = (b[i] << 16) | ((b[i + 1] || 0) << 8) | (b[i + 2] || 0);
      s += LETRAS.charAt(n >> 18) + LETRAS.charAt((n >> 12) & 63);
      if (i + 1 < b.length) s += LETRAS.charAt((n >> 6) & 63);
      if (i + 2 < b.length) s += LETRAS.charAt(n & 63);
    }
    return s;
  }

  function deB64(s) {
    var b = [], acumulado = 0, bits = 0;
    s = String(s || '').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    for (var i = 0; i < s.length; i++) {
      var v = LETRAS.indexOf(s.charAt(i));
      if (v < 0) throw new Error('Texto que não é base64.');
      acumulado = ((acumulado << 6) | v) & 0xffffff;
      bits += 6;
      if (bits >= 8) { bits -= 8; b.push((acumulado >> bits) & 255); }
    }
    return b;
  }

  /* --------------------------------------------------- SHA-256, HMAC, HKDF */

  var K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];

  function sha256(dados) {
    var h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var b = dados.slice(), n = dados.length, w = [];
    function giro(x, k) { return (x >>> k) | (x << (32 - k)); }
    b.push(0x80);
    while (b.length % 64 !== 56) b.push(0);
    var alto = Math.floor(n / 0x20000000), baixo = (n << 3) >>> 0;
    [alto, baixo].forEach(function (x) { b.push((x >>> 24) & 255, (x >>> 16) & 255, (x >>> 8) & 255, x & 255); });
    for (var p = 0; p < b.length; p += 64) {
      for (var i = 0; i < 64; i++) {
        if (i < 16) {
          w[i] = (b[p + i * 4] << 24) | (b[p + i * 4 + 1] << 16) | (b[p + i * 4 + 2] << 8) | b[p + i * 4 + 3];
        } else {
          var a = w[i - 15], c = w[i - 2];
          var s0 = giro(a, 7) ^ giro(a, 18) ^ (a >>> 3), s1 = giro(c, 17) ^ giro(c, 19) ^ (c >>> 10);
          w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
        }
      }
      var v = h.slice();
      for (i = 0; i < 64; i++) {
        var S1 = giro(v[4], 6) ^ giro(v[4], 11) ^ giro(v[4], 25), escolha = (v[4] & v[5]) ^ (~v[4] & v[6]);
        var t1 = (v[7] + S1 + escolha + K[i] + w[i]) | 0;
        var S0 = giro(v[0], 2) ^ giro(v[0], 13) ^ giro(v[0], 22), maioria = (v[0] & v[1]) ^ (v[0] & v[2]) ^ (v[1] & v[2]);
        v = [(t1 + S0 + maioria) | 0, v[0], v[1], v[2], (v[3] + t1) | 0, v[4], v[5], v[6]];
      }
      for (i = 0; i < 8; i++) h[i] = (h[i] + v[i]) | 0;
    }
    var res = [];
    h.forEach(function (x) { res.push((x >>> 24) & 255, (x >>> 16) & 255, (x >>> 8) & 255, x & 255); });
    return res;
  }

  function hmac(chave, dados) {
    var k = chave.length > 64 ? sha256(chave) : chave.slice();
    while (k.length < 64) k.push(0);
    return sha256(k.map(function (x) { return x ^ 0x5c; }).concat(sha256(k.map(function (x) { return x ^ 0x36; }).concat(dados))));
  }

  // HKDF com um bloco só: tudo o que o aviso precisa tem até 32 bytes.
  function derivar(sal, segredo, info, tamanho) {
    return hmac(hmac(sal, segredo), info.concat([1])).slice(0, tamanho);
  }

  /* ----------------------------------------------------------- AES-128-GCM */

  var CAIXA = null;
  function caixaS() {
    if (CAIXA) return CAIXA;
    var p = 1, q = 1, s = [];
    function giro8(x, n) { return ((x << n) | (x >> (8 - n))) & 255; }
    do {
      p = p ^ ((p << 1) & 255) ^ (p & 0x80 ? 0x1b : 0);
      q ^= q << 1; q ^= q << 2; q ^= q << 4; q &= 255;
      if (q & 0x80) q ^= 0x09;
      s[p] = q ^ giro8(q, 1) ^ giro8(q, 2) ^ giro8(q, 3) ^ giro8(q, 4) ^ 0x63;
    } while (p !== 1);
    s[0] = 0x63;
    CAIXA = s;
    return s;
  }

  function abrirChave(chave) {
    var S = caixaS(), w = chave.slice(), r = 1;
    for (var i = 16; i < 176; i += 4) {
      var t = w.slice(i - 4, i);
      if (i % 16 === 0) {
        t = [S[t[1]] ^ r, S[t[2]], S[t[3]], S[t[0]]];
        r = (r << 1) ^ (r & 0x80 ? 0x11b : 0);
      }
      for (var j = 0; j < 4; j++) w.push(w[i - 16 + j] ^ t[j]);
    }
    return w;
  }

  function aes(w, bloco) {
    var S = caixaS(), s = bloco.map(function (x, i) { return x ^ w[i]; });
    function dobro(x) { return ((x << 1) & 255) ^ (x & 0x80 ? 0x1b : 0); }
    for (var volta = 1; volta <= 10; volta++) {
      var t = [];
      for (var i = 0; i < 16; i++) t[i] = S[s[(i + (i % 4) * 4) % 16]];
      if (volta < 10) {
        for (var c = 0; c < 16; c += 4) {
          var a = t.slice(c, c + 4), todos = a[0] ^ a[1] ^ a[2] ^ a[3];
          for (var l = 0; l < 4; l++) t[c + l] = a[l] ^ todos ^ dobro(a[l] ^ a[(l + 1) % 4]);
        }
      }
      s = t.map(function (x, k) { return x ^ w[volta * 16 + k]; });
    }
    return s;
  }

  // Multiplicação do GCM, bit a bit: o aviso é pequeno e não precisa de tabela.
  function vezes(x, y) {
    var z = [0, 0, 0, 0], v = y.slice();
    for (var i = 0; i < 128; i++) {
      if ((x[i >> 5] >>> (31 - (i & 31))) & 1) z = [z[0] ^ v[0], z[1] ^ v[1], z[2] ^ v[2], z[3] ^ v[3]];
      var sai = v[3] & 1;
      v = [v[0] >>> 1, (v[1] >>> 1) | (v[0] << 31), (v[2] >>> 1) | (v[1] << 31), (v[3] >>> 1) | (v[2] << 31)];
      if (sai) v[0] ^= 0xe1000000;
    }
    return z;
  }

  function palavras(b, i) {
    var r = [];
    for (var k = 0; k < 4; k++) r.push(((b[i + k * 4] || 0) << 24) | ((b[i + k * 4 + 1] || 0) << 16) | ((b[i + k * 4 + 2] || 0) << 8) | (b[i + k * 4 + 3] || 0));
    return r;
  }

  // Devolve o texto cifrado com o selo de 16 bytes no fim.
  function aesGcm(chave, nonce, texto) {
    var w = abrirChave(chave), H = palavras(aes(w, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]), 0);
    function contador(n) { return aes(w, nonce.concat([(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255])); }
    var sai = [], y = [0, 0, 0, 0], i;
    function juntar(p) { y = vezes([y[0] ^ p[0], y[1] ^ p[1], y[2] ^ p[2], y[3] ^ p[3]], H); }
    for (i = 0; i < texto.length; i += 16) {
      var fluxo = contador(2 + i / 16);
      for (var k = 0; k < 16 && i + k < texto.length; k++) sai.push(texto[i + k] ^ fluxo[k]);
    }
    for (i = 0; i < sai.length; i += 16) juntar(palavras(sai.slice(i, i + 16), 0));
    juntar([0, 0, 0, sai.length * 8]);
    var selo = contador(1), res = sai.slice();
    for (i = 0; i < 16; i++) res.push(((y[i >> 2] >>> (24 - (i % 4) * 8)) & 255) ^ selo[i]);
    return res;
  }

  /* ---------------------------------------------------------- curva P-256 */

  // Os números grandes só são montados no primeiro uso: se um dia o Apps Script não os
  // aceitar, falha o aviso, e nunca o resto do script.
  var CURVA = null;
  function curva() {
    if (CURVA) return CURVA;
    var N = function (x) { return BigInt(x); };
    CURVA = {
      p: N('0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff'),
      n: N('0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551'),
      b: N('0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604b'),
      x: N('0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296'),
      y: N('0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5'),
      zero: N(0), um: N(1), dois: N(2), tres: N(3), quatro: N(4), oito: N(8)
    };
    return CURVA;
  }

  function resto(a, m) { var r = a % m; return r < curva().zero ? r + m : r; }

  function inverso(a, m) {
    var C = curva(), x = resto(a, m), y = m, u = C.um, v = C.zero;
    while (y) {
      var q = x / y, t = x - q * y;
      x = y; y = t;
      t = u - q * v;
      u = v; v = t;
    }
    return resto(u, m);
  }

  // Pontos em coordenadas de Jacobi, [X, Y, Z], para não inverter a cada passo.
  function dobrar(P) {
    var C = curva(), p = C.p, X = P[0], Y = P[1], Z = P[2];
    if (!Y || !Z) return [C.zero, C.um, C.zero];
    var d = Z * Z % p, g = Y * Y % p, b = X * g % p, a = C.tres * (X - d) * (X + d) % p;
    var x = resto(a * a - C.oito * b, p);
    return [x, resto(a * (C.quatro * b - x) - C.oito * g * g, p), resto((Y + Z) * (Y + Z) - g - d, p)];
  }

  function somar(P, Q) {
    var C = curva(), p = C.p;
    if (!P[2]) return Q;
    if (!Q[2]) return P;
    var z1 = P[2] * P[2] % p, z2 = Q[2] * Q[2] % p, u1 = P[0] * z2 % p, u2 = Q[0] * z1 % p;
    var s1 = P[1] * z2 * Q[2] % p, s2 = Q[1] * z1 * P[2] % p;
    if (u1 === u2) return s1 === s2 ? dobrar(P) : [C.zero, C.um, C.zero];
    var h = resto(u2 - u1, p), i = C.quatro * h * h % p, j = h * i % p, r = resto(C.dois * (s2 - s1), p), v = u1 * i % p;
    var x = resto(r * r - j - C.dois * v, p);
    return [x, resto(r * (v - x) - C.dois * s1 * j, p), C.dois * h * P[2] * Q[2] % p];
  }

  function multiplicar(k, ponto) {
    var C = curva(), P = ponto ? [ponto[0], ponto[1], C.um] : [C.x, C.y, C.um], R = [C.zero, C.um, C.zero];
    var bits = k.toString(2);
    for (var i = 0; i < bits.length; i++) {
      R = dobrar(R);
      if (bits.charAt(i) === '1') R = somar(R, P);
    }
    if (!R[2]) throw new Error('Ponto fora da curva.');
    var z = inverso(R[2], C.p), z2 = z * z % C.p;
    return [R[0] * z2 % C.p, R[1] * z2 * z % C.p];
  }

  function deBytes(b) {
    var h = '0x';
    b.forEach(function (x) { h += (x < 16 ? '0' : '') + x.toString(16); });
    return BigInt(h);
  }

  function para32(n) {
    var h = n.toString(16), b = [];
    while (h.length < 64) h = '0' + h;
    for (var i = 0; i < 64; i += 2) b.push(parseInt(h.substr(i, 2), 16));
    return b;
  }

  function pontoParaBytes(P) { return [4].concat(para32(P[0]), para32(P[1])); }

  // A chave que vem do celular é conferida antes de qualquer conta: tem de estar na curva.
  function pontoDeBytes(b) {
    var C = curva();
    if (b.length !== 65 || b[0] !== 4) throw new Error('Chave do celular em formato desconhecido.');
    var x = deBytes(b.slice(1, 33)), y = deBytes(b.slice(33));
    if (x >= C.p || y >= C.p || resto(y * y - x * x * x + C.tres * x - C.b, C.p) !== C.zero) throw new Error('Chave do celular fora da curva.');
    return [x, y];
  }

  // Par de chaves a partir de 32 bytes sorteados. Devolve null no sorteio que não serve
  // (um em cada 2 elevado a 32), para quem chamou sortear de novo.
  function parDeChaves(sorteio) {
    var C = curva(), d = deBytes(sorteio);
    if (sorteio.length !== 32 || d === C.zero || d >= C.n) return null;
    return { privada: sorteio.slice(), publica: pontoParaBytes(multiplicar(d)) };
  }

  // Segredo que só este par e o celular conseguem calcular (ECDH).
  function segredoComum(privada, publicaDoOutro) { return para32(multiplicar(deBytes(privada), pontoDeBytes(publicaDoOutro))[0]); }

  // Assinatura ES256: r e s, 32 bytes cada. O número de uso único sai da chave e do texto
  // (RFC 6979), e não de um sorteio: repetir um deles entregaria a chave.
  function assinar(privada, texto) {
    var C = curva(), d = deBytes(privada), resumo = sha256(texto), h = resto(deBytes(resumo), C.n), base = privada.concat(para32(h));
    var V = [], k = [];
    for (var i = 0; i < 32; i++) { V.push(1); k.push(0); }
    k = hmac(k, V.concat([0], base)); V = hmac(k, V);
    k = hmac(k, V.concat([1], base)); V = hmac(k, V);
    for (;;) {
      V = hmac(k, V);
      var u = deBytes(V);
      if (u > C.zero && u < C.n) {
        var r = multiplicar(u)[0] % C.n, s = r ? inverso(u, C.n) * (h + r * d) % C.n : C.zero;
        if (r && s) return para32(r).concat(para32(s));
      }
      k = hmac(k, V.concat([0])); V = hmac(k, V);
    }
  }

  /* --------------------------------------------------------------- o aviso */

  // Cartão de identidade do envio (JWT): para qual servidor é, até quando vale e quem manda.
  function cartao(origem, contato, vence, chaves) {
    var texto = paraB64(utf8('{"typ":"JWT","alg":"ES256"}')) + '.' + paraB64(utf8(JSON.stringify({ aud: origem, exp: vence, sub: contato })));
    return texto + '.' + paraB64(assinar(chaves.privada, utf8(texto)));
  }

  // O corpo do envio, que só o celular dono das chaves abre. "passagem" é um par de chaves
  // usado uma vez só, e "sal" são 16 bytes sorteados.
  function lacrar(texto, chaveDoCelular, segredoDoCelular, passagem, sal) {
    var info = utf8('WebPush: info').concat([0], chaveDoCelular, passagem.publica);
    var ikm = derivar(segredoDoCelular, segredoComum(passagem.privada, chaveDoCelular), info, 32);
    var cek = derivar(sal, ikm, utf8('Content-Encoding: aes128gcm').concat([0]), 16);
    var nonce = derivar(sal, ikm, utf8('Content-Encoding: nonce').concat([0]), 12);
    return sal.concat([0, 0, 16, 0, 65], passagem.publica, aesGcm(cek, nonce, utf8(texto).concat([2])));
  }

  return {
    utf8: utf8, paraB64: paraB64, deB64: deB64, sha256: sha256, hmac: hmac, derivar: derivar, aesGcm: aesGcm,
    parDeChaves: parDeChaves, pontoDeBytes: pontoDeBytes, segredoComum: segredoComum, assinar: assinar, cartao: cartao, lacrar: lacrar
  };
})();

if (typeof module !== 'undefined' && module.exports) { module.exports = Cifra; }
