// dist 를 gh-pages 브랜치에 강제 푸시한다. `npm run deploy` 가 빌드 후 실행한다.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const dist = path.join(root, 'dist');
const git = (args, cwd = root) => execFileSync('git', args, { cwd, stdio: ['ignore', 'pipe', 'inherit'] }).toString().trim();

if (!existsSync(path.join(dist, 'index.html'))) throw new Error('dist 가 없습니다. 먼저 빌드하세요.');

const keys = Object.entries(process.env)
  .filter(([k, v]) => /^YT_API_KEY(_\d+)?$/.test(k) && v)
  .map(([, v]) => v);
if (keys.length) {
  const walk = (dir) =>
    readdirSync(dir).flatMap((n) => {
      const p = path.join(dir, n);
      return statSync(p).isDirectory() ? walk(p) : [p];
    });
  const leak = walk(dist).find((f) => {
    const buf = readFileSync(f);
    return keys.some((k) => buf.includes(k));
  });
  if (leak) throw new Error(`비밀 키가 배포 파일에 포함됨: ${path.relative(root, leak)}`);
}

const remote = git(['remote', 'get-url', 'origin']);
writeFileSync(path.join(dist, '.nojekyll'), '');
rmSync(path.join(dist, '.git'), { recursive: true, force: true });
git(['init', '-q', '-b', 'gh-pages'], dist);
git(['add', '-A'], dist);
git(['-c', 'user.name=deploy', '-c', 'user.email=deploy@localhost', 'commit', '-q', '-m', `deploy ${new Date().toISOString()}`], dist);
execFileSync('git', ['push', '-f', remote, 'gh-pages'], { cwd: dist, stdio: 'inherit' });
rmSync(path.join(dist, '.git'), { recursive: true, force: true });
console.log('배포 완료: gh-pages');
