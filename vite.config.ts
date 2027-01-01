import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  // 組み込んだライブラリ（three.js）の著作権表示を、配布物に同梱する
  build: { license: { fileName: 'licenses.md' } },
})
