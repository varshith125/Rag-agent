// PM2 process file for running the app on a server (e.g. AWS EC2).
// Start:   pm2 start ecosystem.config.cjs
// Restart: pm2 restart rag-agent
const path = require("node:path");

module.exports = {
  apps: [
    {
      name: "rag-agent",
      // Run from server/ so server/.env is loaded (it sets PORT and all secrets).
      cwd: path.join(__dirname, "server"),
      script: "src/index.js",
      env: { NODE_ENV: "production" },
      max_memory_restart: "300M",
    },
  ],
};
