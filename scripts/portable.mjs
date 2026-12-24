// Assemble a local Windows release from an existing production build and
// an official Node distribution. A separate output directory prevents
// accidental packaging of source, development tools or local settings.
import { build } from 'esbuild';
import {
  cpSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const [exe, license, out] = process.argv.slice(2);
if (!out || !existsSync(exe) || !existsSync(license)) {
  throw new Error('Usage: node scripts/portable.mjs path/to/node.exe path/to/LICENSE empty-output-dir');
}
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const dir = resolve(out);
if (existsSync(dir) && readdirSync(dir).length) throw new Error('Choose an empty output folder');
if (!existsSync(join(root, 'dist/index.html'))) throw new Error('Run npm run build first');
mkdirSync(dir, { recursive: true });
const bundle = await build({
  absWorkingDir: root,
  entryPoints: ['server.ts'],
  outfile: join(dir, 'console.cjs'),
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  bundle: true,
  metafile: true,
  external: ['vite'],
  define: { 'process.env.NODE_ENV': '"production"', 'import.meta.url': "''" },
});
copyFileSync(exe, join(dir, 'node.exe'));
copyFileSync(license, join(dir, 'NODE-LICENSE.txt'));
cpSync(join(root, 'dist'), join(dir, 'dist'), { recursive: true });
cpSync(join(root, 'notices'), join(dir, 'notices'), { recursive: true });
const deps = new Set([
  'react',
  'react-dom',
  'scheduler',
  'lucide-react',
  'qrcode.react',
  'three',
  'peerjs',
  'matter-js',
  'tailwindcss',
]);
for (const input of Object.keys(bundle.metafile.inputs)) {
  const dep = input.match(/^(.+?\/)?node_modules\/((@[^/]+\/)?[^/]+)/);
  if (dep) deps.add(dep[0].replace(/^node_modules\//, ''));
}
const notices = [];
for (const name of [...deps].sort()) {
  const pkg = join(root, 'node_modules', name);
  if (!existsSync(pkg)) continue;
  const meta = JSON.parse(readFileSync(join(pkg, 'package.json'), 'utf8'));
  const files = readdirSync(pkg).filter((f) => /^(license|notice|copyright)(\.|$)/i.test(f));
  notices.push(
    meta.name + ' ' + meta.version + '  ' + (meta.license || ''),
    ...files.map((file) => readFileSync(join(pkg, file), 'utf8')),
  );
}
writeFileSync(join(dir, 'notices', 'dependencies.txt'), notices.join('\r\n\r\n'));
function save(file, lines) {
  writeFileSync(join(dir, file), lines.join('\r\n') + '\r\n');
}
save('Start PlayCast.cmd', [
  '@echo off',
  'title PlayCast - Keep this window open while playing',
  'cd /d "%~dp0"',
  'set "PORT=3000"',
  'set "PLAYCAST_LAUNCH=1"',
  'set "NODE_ENV=production"',
  'echo Starting PlayCast. Connect your phone and PC to the same private Wi-Fi.',
  '"%~dp0node.exe" "%~dp0console.cjs"',
  'if errorlevel 1 pause',
]);
save('Read me.txt', [
  'PlayCast for Windows x64',
  '',
  '1. Extract the entire ZIP to a folder. Keep all files together.',
  '2. Connect your PC and phones to the same trusted Wi-Fi.',
  '3. Double-click Start PlayCast.cmd. Allow local access on private networks if Windows asks.',
  '4. The console opens on your PC. If needed, open http://localhost:3000/?mode=screen in Chrome or Edge.',
  '5. Scan the QR with a phone camera. The first phone can select and start a game. Repeat with friends.',
  '6. Keep the command window open while playing. Close it when finished.',
  '',
  'If a phone cannot join, use the network selector under the QR to choose your Wi-Fi address.',
  'Guest Wi-Fi may block devices from seeing each other. The printed phone address also accepts the room code.',
  'Do not expose this local room server to the public internet.',
]);
console.log('Portable console built in', dir);
