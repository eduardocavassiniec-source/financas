// Faz o papel do celular nos testes: cria as chaves de uma assinatura, como o navegador
// faria, e abre o aviso com o Node, sem usar nada do script. Se abre aqui, abre lá.
const crypto = require('crypto');

const b64 = b => Buffer.from(b).toString('base64url');

function novoCelular(endereco) {
  const ecdh = crypto.createECDH('prime256v1');
  ecdh.generateKeys();
  const auth = crypto.randomBytes(16);
  return { ecdh, auth, endereco, p256dh: b64(ecdh.getPublicKey()), segredo: b64(auth) };
}

// Celular com chaves conhecidas, para o exemplo da norma e para o navegador dos testes.
function celularCom(privada, auth, endereco) {
  const ecdh = crypto.createECDH('prime256v1');
  ecdh.setPrivateKey(Buffer.from(privada, 'base64url'));
  return { ecdh, auth: Buffer.from(auth, 'base64url'), endereco, p256dh: b64(ecdh.getPublicKey()), segredo: auth };
}

const hkdf = (sal, segredo, info, n) => Buffer.from(crypto.hkdfSync('sha256', segredo, sal, info, n));

function abrir(celular, corpo) {
  const c = Buffer.from(corpo), sal = c.subarray(0, 16), rs = c.readUInt32BE(16), n = c[20], deles = c.subarray(21, 21 + n), cifrado = c.subarray(21 + n);
  if (rs !== 4096 || n !== 65) throw new Error('cabeçalho do aviso fora da norma: rs ' + rs + ', chave de ' + n);
  if (c.length > 4096) throw new Error('aviso grande demais: ' + c.length);
  const minha = celular.ecdh.getPublicKey(), comum = celular.ecdh.computeSecret(deles);
  const ikm = hkdf(celular.auth, comum, Buffer.concat([Buffer.from('WebPush: info\0'), minha, deles]), 32);
  const cek = hkdf(sal, ikm, Buffer.from('Content-Encoding: aes128gcm\0'), 16), nonce = hkdf(sal, ikm, Buffer.from('Content-Encoding: nonce\0'), 12);
  const d = crypto.createDecipheriv('aes-128-gcm', cek, nonce);
  d.setAuthTag(cifrado.subarray(cifrado.length - 16));
  const claro = Buffer.concat([d.update(cifrado.subarray(0, cifrado.length - 16)), d.final()]);
  if (claro[claro.length - 1] !== 2) throw new Error('falta a marca de último pedaço');
  return claro.subarray(0, claro.length - 1).toString('utf8');
}

// Confere a assinatura do envio como o servidor de avisos confere, e devolve o que ela diz.
function lerCartao(autorizacao) {
  const m = /^vapid t=([\w-]+)\.([\w-]+)\.([\w-]+), k=([\w-]+)$/.exec(autorizacao);
  if (!m) throw new Error('Authorization fora do formato: ' + autorizacao);
  const ponto = Buffer.from(m[4], 'base64url');
  const chave = crypto.createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: b64(ponto.subarray(1, 33)), y: b64(ponto.subarray(33)) } });
  const certa = crypto.verify('sha256', Buffer.from(m[1] + '.' + m[2]), { key: chave, dsaEncoding: 'ieee-p1363' }, Buffer.from(m[3], 'base64url'));
  if (!certa) throw new Error('assinatura do envio não confere');
  return { cabeca: JSON.parse(Buffer.from(m[1], 'base64url')), corpo: JSON.parse(Buffer.from(m[2], 'base64url')), chave: m[4] };
}

module.exports = { novoCelular, celularCom, abrir, lerCartao };
