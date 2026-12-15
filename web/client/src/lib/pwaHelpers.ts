export type InstallPlatform = 'ios' | 'chromium-or-other';

/**
 * Identifica se o dispositivo roda iOS/iPadOS (incluindo iPadOS 13+ que reporta MacIntel com touch).
 */
export function isIOSUserAgent(userAgent: string, maxTouchPoints = 0): boolean {
  const ua = userAgent.toLowerCase();
  if (/iphone|ipad|ipod/.test(ua)) return true;
  if (ua.includes('macintosh') && maxTouchPoints > 1) return true;
  return false;
}

/**
 * Classifica a plataforma para o fluxo de instalação do PWA.
 */
export function detectInstallPlatform(userAgent: string, maxTouchPoints = 0): InstallPlatform {
  return isIOSUserAgent(userAgent, maxTouchPoints) ? 'ios' : 'chromium-or-other';
}

/**
 * Verifica se a aplicação já está sendo executada como PWA instalado (standalone/fullscreen/minimal-ui).
 */
export function isStandaloneDisplayMode(params: {
  matchMediaStandalone?: boolean;
  navigatorStandalone?: boolean;
  referrer?: string;
}): boolean {
  if (params.matchMediaStandalone) return true;
  if (params.navigatorStandalone === true) return true;
  if (params.referrer && params.referrer.startsWith('android-app://')) return true;
  return false;
}

/**
 * Determina se o botão de instalação inline deve ser exibido no cabeçalho/menu.
 */
export function shouldShowInstallTrigger(params: {
  isInstalled: boolean;
  isInstallable: boolean;
  isIOS: boolean;
}): boolean {
  if (params.isInstalled) return false;
  return params.isInstallable || params.isIOS;
}

/**
 * Retorna a cor de barra do sistema (theme-color) correspondente ao tema ativo.
 */
export function getThemeColorForMode(resolvedTheme: 'light' | 'dark'): string {
  return resolvedTheme === 'dark' ? '#0D1716' : '#006E58';
}

/**
 * Garante que rotas de API e Google OAuth nunca caiam no fallback offline da SPA.
 */
export function isSwNavigablePath(pathname: string): boolean {
  if (pathname === '/api' || pathname.startsWith('/api/')) return false;
  if (pathname === '/auth' || pathname.startsWith('/auth/')) return false;
  return true;
}
