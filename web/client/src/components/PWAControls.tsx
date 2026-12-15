import { useEffect, useState } from 'react';
import {
  IoCheckmarkCircleOutline,
  IoCloseOutline,
  IoCloudOfflineOutline,
  IoDownloadOutline,
  IoPhonePortraitOutline,
  IoRefreshOutline,
  IoShareOutline,
} from 'react-icons/io5';
import { shouldShowInstallTrigger } from '../lib/pwaHelpers';
import { useOnlineStatus, usePWAInstall } from '../lib/usePWAInstall';
import { toast } from './ui';

type InstallVariant = 'header' | 'sidebar' | 'topbar' | 'card';

function IOSInstallGuideModal({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="modal-card pwa-ios-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pwa-ios-title"
      >
        <div className="pwa-ios-head">
          <div>
            <div className="adm-breadcrumb">NutriVínculo · iPhone / iPad</div>
            <h3 id="pwa-ios-title" className="pwa-ios-title">
              Instalar na Tela de Início
            </h3>
          </div>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={onClose}
            aria-label="Fechar instruções de instalação"
          >
            <IoCloseOutline size={18} />
          </button>
        </div>

        <ol className="pwa-ios-steps">
          <li>
            Toque no botão <strong>Compartilhar</strong>{' '}
            <IoShareOutline size={15} style={{ verticalAlign: '-2px' }} aria-hidden="true" /> na barra do Safari.
          </li>
          <li>
            Role para baixo e toque em <strong>Adicionar à Tela de Início</strong>.
          </li>
          <li>
            Confirme em <strong>Adicionar</strong> para abrir o NutriVínculo em tela cheia como aplicativo.
          </li>
        </ol>

        <div className="adm-modal-actions">
          <button type="button" className="btn btn-primary btn-sm" onClick={onClose}>
            Entendi
          </button>
        </div>
      </div>
    </div>
  );
}

export function PWAInstallButton({ variant = 'sidebar' }: { variant?: InstallVariant }) {
  const { isInstallable, isInstalled, isIOS, offlineReady, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [installing, setInstalling] = useState(false);

  const handleInstallClick = async () => {
    if (isIOS && !isInstallable) {
      setShowIOSGuide(true);
      return;
    }
    setInstalling(true);
    try {
      const accepted = await install();
      if (accepted) {
        toast.show('NutriVínculo instalado no dispositivo.');
      }
    } finally {
      setInstalling(false);
    }
  };

  // Card completo em Configurações e Conta: sempre visível para informar o status do PWA
  if (variant === 'card') {
    return (
      <>
        <div className="card stack pwa-settings-card">
          <div className="pwa-settings-head">
            <div className="pwa-settings-icon" aria-hidden="true">
              <IoPhonePortraitOutline size={22} />
            </div>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div className="card-title" style={{ margin: 0 }}>
                Aplicativo instalável (PWA)
              </div>
              <p className="muted small" style={{ margin: '2px 0 0' }}>
                Instale o NutriVínculo na tela inicial do celular ou computador para acesso rápido em modo janela
                dedicada, com calculadoras clínicas e Tabela TACO prontas mesmo sem internet.
              </p>
            </div>
          </div>

          <div className="pwa-settings-footer">
            {isInstalled ? (
              <div className="pwa-installed-note">
                <IoCheckmarkCircleOutline size={18} aria-hidden="true" />
                <span>Executando em modo aplicativo instalado</span>
              </div>
            ) : isInstallable ? (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => void handleInstallClick()}
                disabled={installing}
              >
                <IoDownloadOutline size={17} aria-hidden="true" />
                <span>{installing ? 'Preparando instalação…' : 'Instalar NutriVínculo'}</span>
              </button>
            ) : isIOS ? (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setShowIOSGuide(true)}
              >
                <IoShareOutline size={17} aria-hidden="true" />
                <span>Como instalar no iPhone / iPad</span>
              </button>
            ) : (
              <p className="muted small" style={{ margin: 0 }}>
                Para instalar neste navegador, clique no ícone de instalação na barra de endereços ou abra o menu do
                navegador e escolha <strong>Instalar aplicativo</strong>.
              </p>
            )}

            {offlineReady && (
              <span className="pwa-cache-status">Cache offline pronto</span>
            )}
          </div>
        </div>

        {showIOSGuide && <IOSInstallGuideModal onClose={() => setShowIOSGuide(false)} />}
      </>
    );
  }

  // Botões inline: ocultam automaticamente quando já instalado ou quando navegador não suporta prompt
  if (!shouldShowInstallTrigger({ isInstalled, isInstallable, isIOS })) {
    return null;
  }

  if (variant === 'header') {
    return (
      <>
        <button
          type="button"
          className="lp-btn lp-btn-outline lp-btn-sm"
          onClick={() => void handleInstallClick()}
          disabled={installing}
        >
          <IoDownloadOutline size={16} aria-hidden="true" />
          <span>{isIOS && !isInstallable ? 'Instalar no iOS' : 'Instalar app'}</span>
        </button>
        {showIOSGuide && <IOSInstallGuideModal onClose={() => setShowIOSGuide(false)} />}
      </>
    );
  }

  if (variant === 'topbar') {
    return (
      <>
        <button
          type="button"
          className="btn btn-outline btn-icon"
          onClick={() => void handleInstallClick()}
          disabled={installing}
          aria-label={isIOS && !isInstallable ? 'Instalar NutriVínculo no iOS' : 'Instalar aplicativo NutriVínculo'}
          title="Instalar aplicativo"
        >
          <IoDownloadOutline size={16} aria-hidden="true" />
        </button>
        {showIOSGuide && <IOSInstallGuideModal onClose={() => setShowIOSGuide(false)} />}
      </>
    );
  }

  return (
    <>
      <button
        type="button"
        className="btn btn-outline btn-sm pwa-sidebar-btn"
        onClick={() => void handleInstallClick()}
        disabled={installing}
      >
        <IoDownloadOutline size={16} aria-hidden="true" />
        <span>{isIOS && !isInstallable ? 'Instalar no iOS' : 'Instalar aplicativo'}</span>
      </button>
      {showIOSGuide && <IOSInstallGuideModal onClose={() => setShowIOSGuide(false)} />}
    </>
  );
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="pwa-offline-banner" role="status" aria-live="polite">
      <IoCloudOfflineOutline size={17} aria-hidden="true" />
      <span>
        <strong>Modo offline</strong> — Calculadoras e Tabela TACO continuam disponíveis; alterações de prontuário
        exigem conexão.
      </span>
    </div>
  );
}

export function PWAUpdateBanner() {
  const { needRefresh, applyUpdate, dismissUpdate } = usePWAInstall();
  if (!needRefresh) return null;

  return (
    <div className="pwa-update-banner" role="status" aria-live="polite">
      <div className="pwa-update-copy">
        <IoRefreshOutline size={17} aria-hidden="true" />
        <span>Nova versão do NutriVínculo disponível.</span>
      </div>
      <div className="pwa-update-actions">
        <button type="button" className="btn btn-primary btn-sm" onClick={() => void applyUpdate()}>
          Atualizar
        </button>
        <button type="button" className="btn btn-outline btn-sm" onClick={dismissUpdate}>
          Depois
        </button>
      </div>
    </div>
  );
}
