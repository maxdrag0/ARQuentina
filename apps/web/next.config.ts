import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /*
    Los paquetes del monorepo se publican como TypeScript sin compilar, así que
    Next los tiene que transpilar él. Evita un paso de build por paquete.
  */
  transpilePackages: ['@arquentina/core', '@arquentina/db', '@arquentina/ia'],
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
