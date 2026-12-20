import { defineConfig } from '@rsbuild/core';

export default defineConfig({
  source: {
    entry: {
      index: './src/main.ts',
    },
  },
  html: {
    template: './index.html',
    title: '救了只鸭',
  },
  server: {
    port: 3000,
    publicDir: {
      name: 'public',
      copyOnBuild: true,
    },
  },
  output: {
    assetPrefix: './',
    polyfill: 'usage',
    distPath: {
      root: 'dist',
    },
  },
});
