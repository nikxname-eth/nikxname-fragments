const { existsSync, readFileSync } = require('node:fs');
const { resolve } = require('node:path');

/** Same env files as nikxart.xyz, so Manifold and WalletConnect IDs are not copied. */
function loadParentEnv(file) {
  const path = resolve(__dirname, '..', file);
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

loadParentEnv('.env');
loadParentEnv('.env.production');
loadParentEnv('.env.local');

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'export',
  distDir: '.next',
  images: { unoptimized: true },
  // Import shared artist config from parent package
  transpilePackages: ['mediabunny'],
  experimental: {
    externalDir: true,
  },
  // Silence Next 16 turbopack + empty custom config warning
  turbopack: {},
  env: {
    NEXT_PUBLIC_MANIFOLD_APP_NAME: process.env.NEXT_PUBLIC_MANIFOLD_APP_NAME,
    NEXT_PUBLIC_MANIFOLD_CLIENT_ID: process.env.NEXT_PUBLIC_MANIFOLD_CLIENT_ID,
    NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID: process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID,
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
    NEXT_PUBLIC_ETH_FALLBACK_WSS: process.env.NEXT_PUBLIC_ETH_FALLBACK_WSS,
  },
  // Allow importing synced collection JSON dumps
  webpack: (config) => {
    config.module.rules.push({
      test: /\.json$/,
      type: 'json',
    });
    return config;
  },
};

module.exports = nextConfig;
