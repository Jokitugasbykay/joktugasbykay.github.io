import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** @type {import('next').NextConfig} */
const nextConfig = {
  turbopack: { root: path.dirname(fileURLToPath(import.meta.url)) },
  trailingSlash: true,
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
