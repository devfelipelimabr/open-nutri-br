import { createApp } from './app';
import { loadConfig } from './config';

const config = loadConfig();
const { app, auth, close } = createApp(config);

// Limpa sessões vencidas ao iniciar e a cada 6 horas.
auth.purgeExpired();
const purgeTimer = setInterval(() => auth.purgeExpired(), 6 * 3_600_000);
purgeTimer.unref();

const server = app.listen(config.port, () => {
  console.log(`OpenNutri BR Web ouvindo em http://localhost:${config.port} (dados em ${config.dataDir})`);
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
