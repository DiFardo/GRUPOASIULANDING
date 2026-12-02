// PM2 process file for VPS deployments (HestiaCP, plain Ubuntu, Docker hosts).
// Build first (`pnpm build`), then: pm2 start ecosystem.config.cjs
module.exports = {
  apps: [
    {
      name: "grupoasiu",
      cwd: __dirname,
      script: "dist/server/entry.mjs",
      instances: 1,
      exec_mode: "fork",
      autorestart: true,
      max_memory_restart: "512M",
      env: {
        NODE_ENV: "production",
        // Solo escucha en localhost: nginx de Hestia es quien expone el sitio.
        HOST: "127.0.0.1",
        PORT: "4321",
      },
    },
  ],
};
