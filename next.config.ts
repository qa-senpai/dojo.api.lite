import type { NextConfig } from 'next';
import path from 'path';

const nextConfig: NextConfig = {
  turbopack: {
    root: path.join(__dirname),
  },
  // jose ships pure ESM; transpile it so Jest (via next/jest) can load it too.
  transpilePackages: ['jose'],
  // better-sqlite3 is a native addon — it must stay a real require(), not be
  // bundled by Turbopack/webpack.
  serverExternalPackages: ['better-sqlite3'],
};

export default nextConfig;
