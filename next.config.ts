import type { NextConfig } from 'next';
import path from 'path';

const nextConfig: NextConfig = {
  turbopack: {
    root: path.join(__dirname),
  },
  // jose ships pure ESM; transpile it so Jest (via next/jest) can load it too.
  transpilePackages: ['jose'],
};

export default nextConfig;
