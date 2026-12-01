/**
 * 링크 미리보기 이미지(public/ogp.jpg) 생성.
 * ogp.html(설정은 src/ogp/ogp.js 의 OGP)을 헤드리스 Edge/Chrome 으로 열어 캔버스를 JPEG 로 받아 저장한다.
 *
 * npm run ogp
 */
import { createServer } from 'vite';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const OUT = path.resolve('public/ogp.jpg');
const PORT = 5288;

const BROWSERS = [
  process.env.OGP_BROWSER,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].filter(Boolean);
const browser = BROWSERS.find((p) => existsSync(p));
if (!browser) {
  console.error('Edge/Chrome 을 찾지 못했습니다. OGP_BROWSER 환경 변수로 실행 파일 경로를 지정하세요.');
  process.exit(1);
}

let done;
const result = new Promise((resolve) => (done = resolve));

const server = await createServer({
  logLevel: 'warn',
  server: { port: PORT, strictPort: true, open: false },
  plugins: [
    {
      name: 'ogp-save',
      configureServer(s) {
        s.middlewares.use('/__ogp/save', (req, res) => {
          const chunks = [];
          req.on('data', (c) => chunks.push(c));
          req.on('end', () => {
            res.end('ok');
            const body = Buffer.concat(chunks);
            if (req.url.includes('error')) done({ error: body.toString() });
            else done({ jpg: body });
          });
        });
      },
    },
  ],
});
await server.listen();

const profile = mkdtempSync(path.join(tmpdir(), 'ogp-'));
const proc = spawn(
  browser,
  [
    '--headless=new',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--hide-scrollbars',
    '--window-size=1200,630',
    `--user-data-dir=${profile}`,
    `http://localhost:${PORT}/ogp.html?save`,
  ],
  { stdio: 'ignore' },
);

const timer = setTimeout(() => done({ error: '60초 안에 이미지가 만들어지지 않았습니다.' }), 60000);
const r = await result;
clearTimeout(timer);
proc.kill();
await server.close();
setTimeout(() => rmSync(profile, { recursive: true, force: true }), 500);

if (r.error) {
  console.error('[ogp] 실패:', r.error);
  process.exit(1);
}
writeFileSync(OUT, r.jpg);
console.log(`[ogp] ${path.relative(process.cwd(), OUT)} ${(r.jpg.length / 1024).toFixed(0)}KB`);
