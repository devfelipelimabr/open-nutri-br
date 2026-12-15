import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { registerSW } from 'virtual:pwa-register';
import { isIOSUserAgent, isStandaloneDisplayMode } from './pwaHelpers';

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface PWAContextValue {
  isInstallable: boolean;
  isInstalled: boolean;
  isIOS: boolean;
  isOnline: boolean;
  needRefresh: boolean;
  offlineReady: boolean;
  install: () => Promise<boolean>;
  applyUpdate: () => Promise<void>;
  dismissUpdate: () => void;
}

const PWAContext = createContext<PWAContextValue>({
  isInstallable: false,
  isInstalled: false,
  isIOS: false,
  isOnline: true,
  needRefresh: false,
  offlineReady: false,
  install: async () => false,
  applyUpdate: async () => undefined,
  dismissUpdate: () => undefined,
});

function readStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return isStandaloneDisplayMode({
    matchMediaStandalone:
      window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: minimal-ui)').matches,
    navigatorStandalone: nav.standalone,
    referrer: document.referrer,
  });
}

export function PWAProvider({ children }: { children: ReactNode }) {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState<boolean>(readStandalone);
  const [isIOS, setIsIOS] = useState<boolean>(false);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [needRefresh, setNeedRefresh] = useState(false);
  const [offlineReady, setOfflineReady] = useState(false);

  const updateSwRef = useRef<((reloadPage?: boolean) => Promise<void>) | null>(null);

  useEffect(() => {
    setIsInstalled(readStandalone());
    setIsIOS(isIOSUserAgent(window.navigator.userAgent, window.navigator.maxTouchPoints ?? 0));

    const mq = window.matchMedia('(display-mode: standalone)');
    const handleDisplayMode = () => setIsInstalled(readStandalone());
    mq.addEventListener('change', handleDisplayMode);

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    // Registra o Service Worker gerado pelo vite-plugin-pwa (Workbox)
    if ('serviceWorker' in navigator) {
      updateSwRef.current = registerSW({
        immediate: true,
        onNeedRefresh() {
          setNeedRefresh(true);
        },
        onOfflineReady() {
          setOfflineReady(true);
        },
        onRegisterError(err: unknown) {
          console.warn('[nutrivinculo-pwa] registerSW error:', err);
        },
      });
    }

    return () => {
      mq.removeEventListener('change', handleDisplayMode);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const install = useCallback(async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  }, [deferredPrompt]);

  const applyUpdate = useCallback(async () => {
    setNeedRefresh(false);
    if (updateSwRef.current) {
      await updateSwRef.current(true);
    } else {
      window.location.reload();
    }
  }, []);

  const dismissUpdate = useCallback(() => setNeedRefresh(false), []);

  const value = useMemo<PWAContextValue>(
    () => ({
      isInstallable: Boolean(deferredPrompt),
      isInstalled,
      isIOS,
      isOnline,
      needRefresh,
      offlineReady,
      install,
      applyUpdate,
      dismissUpdate,
    }),
    [deferredPrompt, isInstalled, isIOS, isOnline, needRefresh, offlineReady, install, applyUpdate, dismissUpdate],
  );

  return <PWAContext.Provider value={value}>{children}</PWAContext.Provider>;
}

export function usePWAInstall() {
  const ctx = useContext(PWAContext);
  return {
    isInstallable: ctx.isInstallable,
    isInstalled: ctx.isInstalled,
    isIOS: ctx.isIOS,
    offlineReady: ctx.offlineReady,
    needRefresh: ctx.needRefresh,
    install: ctx.install,
    applyUpdate: ctx.applyUpdate,
    dismissUpdate: ctx.dismissUpdate,
  };
}

export function useOnlineStatus(): boolean {
  return useContext(PWAContext).isOnline;
}
