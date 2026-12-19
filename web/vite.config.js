import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const devHost = process.env.VITE_HOST || 'localhost';
const configuredHosts = (process.env.VITE_ALLOWED_HOSTS || '').split(',').map((h) => h.trim()).filter(Boolean);
const allowedHosts = [...new Set(['.e2b.app', ...configuredHosts])];

export default defineConfig({
  base: './',
  define: { global: 'globalThis' },
  // پیش‌فرض فقط localhost؛ برای دسترسی از شبکه/کانتینر: VITE_HOST=0.0.0.0
  // و میزبان‌های مجاز را با VITE_ALLOWED_HOSTS (جداشده با کاما) مشخص کنید.
  server: {
    host: devHost,
    port: 5173,
    allowedHosts,
    // فقط پوشهٔ وب و assets (دیکشنری) در دسترس سرور توسعه باشد، نه کل پروژه
    fs: { allow: ['.', '../assets'] },
  },
  preview: {
    host: devHost,
    port: 4173,
    allowedHosts,
  },
  worker: { format: 'es' },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 4000,
  },
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/*.png', 'favicon.svg'],
      manifest: {
        name: 'زبان‌لند — LangLand',
        short_name: 'زبان‌لند',
        description: 'یادگیری انگلیسی با کتاب خواندن، دیکشنری فارسی آفلاین و لایتنر FSRS؛ ترجمهٔ آنلاین اختیاری',
        lang: 'fa',
        dir: 'rtl',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'any',
        background_color: '#15181D',
        theme_color: '#15181D',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,woff2,png,jpg,jpeg,svg,gz,epub,json,webmanifest}'],
        // دیکشنری انگلیسی (حدود ۵ مگابایت) پیش‌بارگذاری نمی‌شود؛ اولین درخواستِ
        // «تعریف انگلیسی» آن را می‌آورد و بعد در Cache Storage می‌ماند.
        globIgnores: ['catalog/**/*.epub', 'assets/dictionary-en*.gz'],
        maximumFileSizeToCacheInBytes: 12 * 1024 * 1024,
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
      },
      devOptions: { enabled: false },
    }),
  ],
});
