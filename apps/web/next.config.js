/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ["@repo/common", "@repo/frontend-common"],
  reactStrictMode: true,
};

module.exports = nextConfig;
