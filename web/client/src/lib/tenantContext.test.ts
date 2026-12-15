import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractOAuthExchangeCodeFromHash,
  formatSubdomainLabel,
  isSafeAvatarUrl,
  normalizeRootDomain,
} from './tenantContext';

test('extractOAuthExchangeCodeFromHash extrai código hex válido e limpa o hash', () => {
  const validHex = 'a'.repeat(64);
  const res = extractOAuthExchangeCodeFromHash(`#oauth_exchange=${validHex}`);
  assert.equal(res.code, validHex);
  assert.equal(res.cleanHash, '');
});

test('extractOAuthExchangeCodeFromHash preserva outros parâmetros do hash', () => {
  const validHex = '0123456789abcdef'.repeat(4);
  const res = extractOAuthExchangeCodeFromHash(`#tab=perfil&oauth_exchange=${validHex}&foo=bar`);
  assert.equal(res.code, validHex);
  assert.equal(res.cleanHash, '#tab=perfil&foo=bar');
});

test('extractOAuthExchangeCodeFromHash rejeita valores malformados ou ausentes', () => {
  assert.deepEqual(extractOAuthExchangeCodeFromHash(''), { code: null, cleanHash: '' });
  assert.deepEqual(extractOAuthExchangeCodeFromHash('#section'), { code: null, cleanHash: '#section' });
  assert.deepEqual(extractOAuthExchangeCodeFromHash('#oauth_exchange=not-hex!'), { code: null, cleanHash: '' });
});

test('isSafeAvatarUrl aceita apenas HTTPS', () => {
  assert.equal(isSafeAvatarUrl('https://lh3.googleusercontent.com/a/photo'), true);
  assert.equal(isSafeAvatarUrl('javascript:alert(1)'), false);
  assert.equal(isSafeAvatarUrl('http://example.com/a.png'), false);
});

test('normalizeRootDomain remove esquema e barra final do domínio base', () => {
  assert.equal(normalizeRootDomain('https://nutri-vinculo.discloud.dev/'), 'nutri-vinculo.discloud.dev');
  assert.equal(normalizeRootDomain('http://nutri-vinculo.discloud.dev/entrar'), 'nutri-vinculo.discloud.dev');
  assert.equal(normalizeRootDomain(null), 'nutri-vinculo.discloud.dev');
  assert.equal(
    formatSubdomainLabel('clinica-raiz', 'https://nutri-vinculo.discloud.dev'),
    'clinica-raiz.nutri-vinculo.discloud.dev',
  );
});
