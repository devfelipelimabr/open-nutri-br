import { useQueryClient } from '@tanstack/react-query';
import { useState, type ChangeEvent, type FormEvent } from 'react';
import { IoCloudDownloadOutline, IoCloudUploadOutline, IoLockClosedOutline } from 'react-icons/io5';
import {
  decryptBackup,
  encryptBackup,
  isEncryptedBackup,
  MIN_PASSWORD_LENGTH,
  WrongPasswordError,
  type EncryptedBackupFile,
} from '@mobile/data/services/backupCrypto';
import type { BackupFile } from '@mobile/data/services/backupService';
import { formatDateTime } from '@mobile/lib/format';
import { toast } from '../components/ui';
import { api, ApiError } from '../lib/api';
import { useSettings } from '../lib/auth';
import { downloadTextFile } from '../lib/print';

const randomBytes = (length: number) => {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return bytes;
};

export function BackupPage() {
  const { data: settingsData } = useSettings();
  const qc = useQueryClient();

  const [exportPass, setExportPass] = useState('');
  const [exportPassConfirm, setExportPassConfirm] = useState('');
  const [exporting, setExporting] = useState(false);

  const [pendingRaw, setPendingRaw] = useState<string | null>(null);
  const [pendingEncrypted, setPendingEncrypted] = useState<EncryptedBackupFile | null>(null);
  const [pendingFilename, setPendingFilename] = useState('');
  const [restorePass, setRestorePass] = useState('');
  const [restoring, setRestoring] = useState(false);

  const handleExport = async (e: FormEvent) => {
    e.preventDefault();
    if (exportPass.length < MIN_PASSWORD_LENGTH) {
      toast.error(`A senha precisa ter pelo menos ${MIN_PASSWORD_LENGTH} caracteres.`);
      return;
    }
    if (exportPass !== exportPassConfirm) {
      toast.error('As senhas não conferem.');
      return;
    }
    setExporting(true);
    try {
      const { backup } = await api.exportBackup();
      const encrypted = await encryptBackup(JSON.stringify(backup), exportPass, randomBytes);
      const stamp = new Date().toISOString().slice(0, 10);
      downloadTextFile(`nutrivinculo-backup-${stamp}.onutri.json`, JSON.stringify(encrypted));
      setExportPass('');
      setExportPassConfirm('');
      toast.show('Backup cifrado exportado com sucesso.');
      void qc.invalidateQueries({ queryKey: ['settings'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Erro ao exportar backup.');
    } finally {
      setExporting(false);
    }
  };

  const handleFileSelect = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPendingFilename(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      try {
        const parsed = JSON.parse(text);
        if (isEncryptedBackup(parsed)) {
          setPendingEncrypted(parsed);
          setPendingRaw(null);
        } else {
          setPendingRaw(text);
          setPendingEncrypted(null);
        }
      } catch {
        toast.error('Arquivo inválido (não é um JSON de backup do NutriVínculo).');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleRestore = async (e: FormEvent) => {
    e.preventDefault();
    if (!window.confirm('Restaurar este backup substituirá TODOS os dados atuais da sua conta. Deseja continuar?')) {
      return;
    }
    setRestoring(true);
    try {
      let plainJson = pendingRaw;
      if (pendingEncrypted) {
        plainJson = await decryptBackup(pendingEncrypted, restorePass);
      }
      if (!plainJson) throw new Error('Selecione um arquivo de backup.');
      const backup = JSON.parse(plainJson) as BackupFile;
      await api.restoreBackup(backup);
      setPendingRaw(null);
      setPendingEncrypted(null);
      setRestorePass('');
      toast.show('Backup restaurado com sucesso.');
      void qc.invalidateQueries();
    } catch (err) {
      if (err instanceof WrongPasswordError) {
        toast.error(err.message);
      } else if (err instanceof ApiError) {
        toast.error(err.message);
      } else {
        toast.error('Não foi possível restaurar o backup.');
      }
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="page-header">
        <div>
          <h1>Backup e restauração</h1>
          <p>
            Criptografia AES-256-GCM + PBKDF2-SHA256 feita no seu navegador. 100% compatível com backups do app
            Android e iOS.
          </p>
        </div>
      </div>

      {settingsData?.settings.last_backup_at && (
        <div className="callout callout-success">
          Último backup exportado em {formatDateTime(settingsData.settings.last_backup_at)}.
        </div>
      )}

      <div className="grid-2" style={{ alignItems: 'start' }}>
        <form onSubmit={handleExport} className="card stack">
          <div className="card-title">
            <span className="row">
              <IoCloudDownloadOutline size={20} color="var(--primary)" /> Exportar backup cifrado
            </span>
          </div>
          <p className="muted small" style={{ margin: 0 }}>
            Inclui pacientes, atendimentos, cálculos, planos alimentares, anexos, agenda, tarefas e favoritas. A senha
            não é enviada ao servidor.
          </p>
          <div className="field">
            <label htmlFor="bk-pass">Senha do backup (mín. {MIN_PASSWORD_LENGTH} caracteres)</label>
            <input
              id="bk-pass"
              className="input"
              type="password"
              required
              minLength={MIN_PASSWORD_LENGTH}
              value={exportPass}
              onChange={(e) => setExportPass(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="bk-pass2">Confirmar senha</label>
            <input
              id="bk-pass2"
              className="input"
              type="password"
              required
              minLength={MIN_PASSWORD_LENGTH}
              value={exportPassConfirm}
              onChange={(e) => setExportPassConfirm(e.target.value)}
            />
          </div>
          <button type="submit" className="btn btn-primary" disabled={exporting}>
            <IoLockClosedOutline size={17} /> {exporting ? 'Cifrando e baixando…' : 'Exportar backup'}
          </button>
        </form>

        <form onSubmit={handleRestore} className="card stack">
          <div className="card-title">
            <span className="row">
              <IoCloudUploadOutline size={20} color="var(--primary)" /> Restaurar backup
            </span>
          </div>
          <p className="muted small" style={{ margin: 0 }}>
            Importe um arquivo gerado aqui ou no app Android/iOS. Todos os dados atuais da sua conta serão
            substituídos.
          </p>

          <label className="btn btn-outline" style={{ cursor: 'pointer' }}>
            <IoCloudUploadOutline size={18} />
            <span>{pendingFilename || 'Escolher arquivo de backup (.json / .onutri)'}</span>
            <input type="file" accept=".json,.onutri,application/json" hidden onChange={handleFileSelect} />
          </label>

          {pendingEncrypted && (
            <div className="field">
              <label htmlFor="bk-rpass">Senha do arquivo cifrado</label>
              <input
                id="bk-rpass"
                className="input"
                type="password"
                required
                value={restorePass}
                onChange={(e) => setRestorePass(e.target.value)}
                placeholder="Digite a senha usada ao exportar"
              />
            </div>
          )}

          {(pendingRaw || pendingEncrypted) && (
            <button type="submit" className="btn btn-danger" disabled={restoring}>
              {restoring ? 'Decifrando e restaurando…' : 'Restaurar e substituir dados atuais'}
            </button>
          )}
        </form>
      </div>
    </div>
  );
}
