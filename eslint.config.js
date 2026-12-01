// Lints the JavaScript (gate scripts, build scripts, configs). TypeScript and .astro files
// are typechecked by `npm run typecheck` instead: typescript-eslint and @astrojs/check
// don't support TypeScript 7 yet (PLAN.md, open questions).
import js from '@eslint/js';

export default [
  { ignores: ['dist/', '.vercel/', '.astro/', 'gate-report/', 'node_modules/'] },
  js.configs.recommended,
  {
    files: ['**/*.{js,mjs}'],
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module', globals: { process: 'readonly', console: 'readonly', URL: 'readonly', URLSearchParams: 'readonly', fetch: 'readonly', setTimeout: 'readonly', clearTimeout: 'readonly', setInterval: 'readonly', clearInterval: 'readonly', Buffer: 'readonly', TextEncoder: 'readonly', TextDecoder: 'readonly', AbortSignal: 'readonly', AbortController: 'readonly', Response: 'readonly', Request: 'readonly', Headers: 'readonly', structuredClone: 'readonly', queueMicrotask: 'readonly', performance: 'readonly', document: 'readonly', window: 'readonly', location: 'readonly', localStorage: 'readonly', matchMedia: 'readonly', getComputedStyle: 'readonly', innerHeight: 'readonly', innerWidth: 'readonly', navigator: 'readonly', scrollY: 'readonly', CSS: 'readonly', HTMLElement: 'readonly', HTMLDetailsElement: 'readonly', Node: 'readonly', NodeList: 'readonly', requestAnimationFrame: 'readonly', IntersectionObserver: 'readonly', PerformanceObserver: 'readonly', scrollTo: 'readonly', NodeFilter: 'readonly', Blob: 'readonly' } },
    rules: { 'no-unused-vars': ['error', { argsIgnorePattern: '^_', caughtErrors: 'none' }] },
  },
];
