import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createApp } from './app';
import { loadConfig, WEB_ROOT } from './config';
import { initSqlite } from './db/sqlite';

async function main() {
  const config = loadConfig();

  if (
    !fs.existsSync(path.join(config.clientDist, 'index.html')) &&
    fs.existsSync(path.join(WEB_ROOT, 'client', 'index.html'))
  ) {
    console.log('Construindo interface web do OpenNutri BR...');
    execSync('npm run build:client', { cwd: WEB_ROOT, stdio: 'inherit' });
  }

  await initSqlite();
  const { app, auth, close } = createApp(config);

  // Limpa sessões vencidas ao iniciar e a cada 6 horas.
  auth.purgeExpired();
  const purgeTimer = setInterval(() => auth.purgeExpired(), 6 * 3_600_000);
  (purgeTimer as unknown as NodeJS.Timeout).unref?.();

  const server = app.listen(config.port, '0.0.0.0', () => {
    console.log(`OpenNutri BR Web ouvindo em http://0.0.0.0:${config.port} (dados em ${config.dataDir}, estáticos em ${config.clientDist})`);
  });

  function shutdown() {
    clearInterval(purgeTimer);
    server.close(() => {
      close();
      process.exit(0);
    });
  }

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('[opennutri-web] falha ao iniciar:', err);
  process.exit(1);
});
