import { defineConfig, loadEnv } from 'vite';
import path from 'node:path';

/** YT_API_KEY 가 클라이언트 코드/번들에 섞이면 개발 서버·빌드를 즉시 실패시킨다. */
function guardSecrets(secrets) {
  const hit = (text) => secrets.some((s) => text.includes(s));
  return {
    name: 'guard-secrets',
    transform(code, id) {
      if (hit(code)) this.error(`비밀 키가 클라이언트 코드에 포함됨: ${id}`);
    },
    generateBundle(_, bundle) {
      for (const f of Object.values(bundle)) {
        const text = f.type === 'chunk' ? f.code : String(f.source);
        if (hit(text)) this.error(`비밀 키가 빌드 결과에 포함됨: ${f.fileName}`);
      }
    },
  };
}

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const leaked = Object.keys(env).filter((k) => k.startsWith('VITE_') && /KEY|SECRET|TOKEN/i.test(k));
  if (leaked.length) throw new Error(`${leaked.join(', ')}: VITE_ 접두사 변수는 브라우저에 노출됩니다. 접두사를 빼세요.`);
  const secrets = Object.entries(env)
    .filter(([k, v]) => /^YT_API_KEY(_\d+)?$/.test(k) && v)
    .map(([, v]) => v);

  return {
    root: '.',
    // Cloudflare Workers 는 도메인 루트에서 서빙한다. 하위 경로에 올릴 때만 BASE_PATH 로 덮어쓴다 (예: /youtuberpopup/)
    base: process.env.BASE_PATH || '/',
    publicDir: 'public',
    envPrefix: 'VITE_',
    plugins: [guardSecrets(secrets)],
    resolve: {
      alias: {
        '@fonts': path.resolve(__dirname, 'web'),
      },
    },
    server: {
      port: 5173,
      open: true,
    },
    build: {
      chunkSizeWarningLimit: 700,
      rollupOptions: {
        output: {
          manualChunks: (id) => (id.includes('node_modules/three') ? 'three' : undefined),
        },
      },
    },
  };
});
