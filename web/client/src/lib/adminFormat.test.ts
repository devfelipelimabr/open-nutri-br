import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatBytes,
  formatDateTimePt,
  formatUptime,
  summarizeUserAgent,
} from './adminFormat';

test('formatBytes formata bytes, KB e MB no padrão pt-BR', () => {
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(1024), '1,0 KB');
  assert.equal(formatBytes(2_621_440), '2,5 MB');
});

test('formatUptime resume segundos, horas e dias', () => {
  assert.equal(formatUptime(42), '42s');
  assert.equal(formatUptime(3660), '1h 1m');
  assert.equal(formatUptime(90000), '1d 1h');
});

test('summarizeUserAgent identifica navegador e sistema operacional', () => {
  assert.equal(
    summarizeUserAgent(
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/126.0.0.0 Mobile Safari/537.36',
    ),
    'Chrome · Android',
  );
  assert.equal(
    summarizeUserAgent(
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15',
    ),
    'Safari · macOS',
  );
  assert.equal(summarizeUserAgent(null), 'Dispositivo web');
});

test('formatDateTimePt lida com entradas vazias ou inválidas sem erro', () => {
  assert.equal(formatDateTimePt(null), '—');
  assert.equal(formatDateTimePt('invalida'), '—');
  assert.ok(formatDateTimePt('2026-12-15T12:30:00.000Z').includes('15/12/26'));
});
