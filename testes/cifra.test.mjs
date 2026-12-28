// A cifra dos avisos contra os exemplos das normas e contra o Node.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const C = require('../script/cifra.js');
const { novoCelular, celularCom, abrir, lerCartao } = require('./abre-aviso.js');

const hex = b => Buffer.from(b).toString('hex');
const sorteio = n => [...crypto.randomBytes(n)];
const par = () => C.parDeChaves(sorteio(32));

test('textos e base64: acento, emoji e tamanhos que não fecham de três em três', () => {
  ['', 'a', 'ab', 'abc', 'Eduardo lançou Pão de queijo 🧀, R$ 12,00', '100% é % mesmo'].forEach(s => {
    const b = C.utf8(s);
    assert.deepEqual(b, [...Buffer.from(s, 'utf8')], s);
    assert.equal(C.paraB64(b), Buffer.from(s).toString('base64url'));
    assert.deepEqual(C.deB64(C.paraB64(b)), b);
    assert.deepEqual(C.deB64(Buffer.from(s).toString('base64')), b, 'aceita também o base64 comum');
  });
  assert.throws(() => C.deB64('não é'), /base64/);
});

test('SHA-256 e HMAC iguais aos do Node, em todos os tamanhos perto da virada de bloco', () => {
  for (const n of [0, 1, 3, 54, 55, 56, 57, 63, 64, 65, 119, 120, 128, 300, 1000]) {
    const d = sorteio(n), k = sorteio(n % 90 + 1);
    assert.equal(hex(C.sha256(d)), crypto.createHash('sha256').update(Buffer.from(d)).digest('hex'), 'sha ' + n);
    assert.equal(hex(C.hmac(k, d)), crypto.createHmac('sha256', Buffer.from(k)).update(Buffer.from(d)).digest('hex'), 'hmac ' + n);
  }
});

test('AES-128-GCM igual ao do Node, de vazio a mais de um quilobyte', () => {
  for (const n of [0, 1, 15, 16, 17, 31, 32, 33, 200, 1111]) {
    const k = sorteio(16), v = sorteio(12), t = sorteio(n);
    const c = crypto.createCipheriv('aes-128-gcm', Buffer.from(k), Buffer.from(v));
    const certo = Buffer.concat([c.update(Buffer.from(t)), c.final(), c.getAuthTag()]);
    assert.equal(hex(C.aesGcm(k, v, t)), certo.toString('hex'), n + ' bytes');
  }
});

test('chaves da curva P-256: a pública e o segredo comum iguais aos do Node', () => {
  for (let i = 0; i < 25; i++) {
    const meu = par(), dele = crypto.createECDH('prime256v1');
    dele.generateKeys();
    const espelho = crypto.createECDH('prime256v1');
    espelho.setPrivateKey(Buffer.from(meu.privada));
    assert.equal(hex(meu.publica), espelho.getPublicKey('hex'));
    assert.equal(hex(C.segredoComum(meu.privada, [...dele.getPublicKey()])), dele.computeSecret(Buffer.from(meu.publica)).toString('hex'));
  }
  assert.equal(C.parDeChaves(new Array(32).fill(0)), null, 'zero não serve de chave');
  assert.equal(C.parDeChaves(new Array(32).fill(255)), null, 'maior que a ordem da curva também não');
});

test('chave de celular que não está na curva é recusada antes de qualquer conta', () => {
  const p = par().publica;
  assert.doesNotThrow(() => C.pontoDeBytes(p));
  const torta = p.slice(); torta[64] ^= 1;
  assert.throws(() => C.pontoDeBytes(torta), /fora da curva/);
  assert.throws(() => C.pontoDeBytes(p.slice(0, 64)), /formato/);
  assert.throws(() => C.pontoDeBytes([2].concat(p.slice(1))), /formato/);
});

test('assinatura ES256: os exemplos da RFC 6979 e a conferência do Node', () => {
  const chave = [...Buffer.from('C9AFA9D845BA75166B5C215767B1D6934E50C3DB36E89B127B8A622B120F6721', 'hex')];
  assert.equal(hex(C.assinar(chave, C.utf8('sample'))).toUpperCase(),
    'EFD48B2AACB6A8FD1140DD9CD45E81D69D2C877B56AAF991C34D0EA84EAF3716' + 'F7CB1C942D657C41D436C7A1B6E29F65F3E900DBB9AFF4064DC4AB2F843ACDA8');
  assert.equal(hex(C.assinar(chave, C.utf8('test'))).toUpperCase(),
    'F1ABB023518351CD71D881567B1EA663ED3EFCF6C5132B354F28D3B0B7D38367' + '019F4113742A2B14BD25926B49C649155F267E60D3814B4C0CC84250E46F0083');
  for (let i = 0; i < 25; i++) {
    const chaves = par(), lido = lerCartao('vapid t=' + C.cartao('https://fcm.googleapis.com', 'https://exemplo.com', 1800000000 + i, chaves) + ', k=' + C.paraB64(chaves.publica));
    assert.deepEqual(lido.cabeca, { typ: 'JWT', alg: 'ES256' });
    assert.deepEqual(lido.corpo, { aud: 'https://fcm.googleapis.com', exp: 1800000000 + i, sub: 'https://exemplo.com' });
  }
});

test('o aviso cifrado do exemplo da RFC 8291, byte a byte', () => {
  const de = s => C.deB64(s);
  const privada = de('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw'), passagem = C.parDeChaves(privada);
  assert.equal(C.paraB64(passagem.publica), 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8');
  const celular = 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4';
  const corpo = C.lacrar('When I grow up, I want to be a watermelon', de(celular), de('BTBZMqHH6r4Tts7J_aSIgg'), passagem, de('DGv6ra1nlYgDCS1FRnbzlw'));
  assert.equal(C.paraB64(corpo), 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
  assert.equal(abrir(celularCom('q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94', 'BTBZMqHH6r4Tts7J_aSIgg'), corpo), 'When I grow up, I want to be a watermelon');
});

test('o celular abre o que o script lacra, e ninguém mais abre', () => {
  for (let i = 0; i < 25; i++) {
    const cel = novoCelular(), texto = 'Eduardo lançou Combustível, R$\u00a0' + i + ',00 ' + 'á'.repeat(i * 12);
    const corpo = C.lacrar(texto, C.deB64(cel.p256dh), C.deB64(cel.segredo), par(), sorteio(16));
    assert.equal(abrir(cel, corpo), texto);
    assert.throws(() => abrir(novoCelular(), corpo));
  }
});
