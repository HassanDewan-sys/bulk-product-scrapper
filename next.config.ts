/** @type {import('next').NextConfig} */
const nextConfig = {
  serverExternalPackages: ['puppeteer-core', 'puppeteer'],
  experimental: {
    // Remove the invalid experimental key
  },
  // Add turbopack configuration
  turbopack: {},
};

module.exports = nextConfig;