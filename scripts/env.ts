// Loads .env.local, so the command-line scripts use the same CoinGecko key and Solana RPC as the site.
// Without the file they run in public mode. Import it first: `import "./env";`
try {
  process.loadEnvFile(".env.local");
} catch {
  // no local settings: public mode
}
