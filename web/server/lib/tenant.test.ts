import { describe, expect, it } from 'vitest';
import {
  buildTenantUrl,
  extractSubdomainFromHost,
  normalizeSubdomain,
  validateSubdomain,
} from './tenant';

describe('tenant subdomain helpers', () => {
  it('normalizes accents, spaces, and punctuation into clean slugs', () => {
    expect(normalizeSubdomain('Clínica Saúde & Nutrição')).toBe('clinica-saude-nutricao');
    expect(normalizeSubdomain('  ---Dra. Ágatha---  ')).toBe('dra-agatha');
  });

  it('validates format, length, and reserved names', () => {
    expect(validateSubdomain('clinica-raiz')).toEqual({ ok: true, slug: 'clinica-raiz' });
    expect(validateSubdomain('ab').ok).toBe(false);
    expect(validateSubdomain('-invalido').ok).toBe(false);
    expect(validateSubdomain('invalido-').ok).toBe(false);
    expect(validateSubdomain('admin').ok).toBe(false);
    expect(validateSubdomain('www').ok).toBe(false);
    expect(validateSubdomain('api').ok).toBe(false);
  });

  it('extracts subdomain from wildcard BASE_DOMAIN and local dev hosts', () => {
    expect(extractSubdomainFromHost('clinica-ana.nutrivinculo.com.br', 'nutrivinculo.com.br')).toBe('clinica-ana');
    expect(extractSubdomainFromHost('clinica-ana.nutrivinculo.com.br:443', 'nutrivinculo.com.br')).toBe('clinica-ana');
    expect(extractSubdomainFromHost('nutrivinculo.com.br', 'nutrivinculo.com.br')).toBeNull();
    expect(extractSubdomainFromHost('www.nutrivinculo.com.br', 'nutrivinculo.com.br')).toBeNull();
    expect(extractSubdomainFromHost('a.b.nutrivinculo.com.br', 'nutrivinculo.com.br')).toBeNull();
    expect(extractSubdomainFromHost('dra-clara.localhost:3000')).toBe('dra-clara');
    expect(extractSubdomainFromHost('localhost:3000')).toBeNull();
    expect(extractSubdomainFromHost('127.0.0.1:3000')).toBeNull();
    expect(extractSubdomainFromHost('ais-dev-xyz.us-west1.run.app')).toBeNull();
  });

  it('builds wildcard subdomain URLs when baseDomain is configured and query fallback otherwise', () => {
    expect(buildTenantUrl('clinica-ana', 'nutrivinculo.com.br', 'https://app.example.com')).toBe(
      'https://clinica-ana.nutrivinculo.com.br',
    );
    expect(buildTenantUrl('clinica-ana', undefined, 'https://nutri-vinculo.discloud.dev')).toBe(
      'https://nutri-vinculo.discloud.dev/?tenant=clinica-ana',
    );
  });
});
