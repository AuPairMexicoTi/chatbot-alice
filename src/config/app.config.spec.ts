import { parseTrustProxy } from './app.config';

describe('parseTrustProxy', () => {
  it('usa 1 salto detras de Caddy en produccion por defecto', () => {
    expect(parseTrustProxy(undefined, 'production')).toBe(1);
    expect(parseTrustProxy('', 'production')).toBe(1);
  });

  it('no confia en proxies fuera de produccion por defecto', () => {
    expect(parseTrustProxy(undefined, 'development')).toBe(false);
  });

  it('respeta valores explicitos', () => {
    expect(parseTrustProxy('2', 'development')).toBe(2);
    expect(parseTrustProxy('0', 'production')).toBe(0);
    expect(parseTrustProxy('true', 'development')).toBe(true);
    expect(parseTrustProxy('false', 'production')).toBe(false);
  });

  it('ignora valores invalidos', () => {
    expect(parseTrustProxy('abc', 'production')).toBe(false);
    expect(parseTrustProxy('-1', 'production')).toBe(false);
  });
});
