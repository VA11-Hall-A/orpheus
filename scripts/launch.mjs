import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { execSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
};

function parseArgs(argv) {
  let noOpen = false;
  let port = 5173;
  for (const arg of argv) {
    if (arg === '--no-open') {
      noOpen = true;
    } else if (arg.startsWith('--port=')) {
      const parsed = Number(arg.slice('--port='.length));
      if (Number.isInteger(parsed) && parsed > 0 && parsed < 65536) {
        port = parsed;
      }
    }
  }
  return { noOpen, port };
}

function ensureBuilt() {
  const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  if (!fs.existsSync(path.join(ROOT_DIR, 'node_modules'))) {
    console.log('[Orpheus] 首次运行，正在安装依赖 (npm install)...');
    execSync(`${npmCmd} install`, { cwd: ROOT_DIR, stdio: 'inherit' });
  }
  if (!fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
    console.log('[Orpheus] 首次运行，正在构建前端资源 (npm run build)...');
    execSync(`${npmCmd} run build`, { cwd: ROOT_DIR, stdio: 'inherit' });
  }
}

function checkExistingInstance(port) {
  return new Promise((resolve) => {
    const req = http.get(
      { host: '127.0.0.1', port, path: '/', timeout: 500 },
      (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          body += chunk;
          if (body.length > 4096) res.destroy();
        });
        res.on('end', () => {
          resolve(res.statusCode === 200 && body.includes('Orpheus'));
        });
        res.on('close', () => {
          resolve(res.statusCode === 200 && body.includes('Orpheus'));
        });
      },
    );
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
  });
}

function openBrowser(url) {
  if (process.platform === 'win32') {
    spawn('cmd', ['/c', 'start', '', url], { stdio: 'ignore', detached: true }).unref();
  } else if (process.platform === 'darwin') {
    spawn('open', [url], { stdio: 'ignore', detached: true }).unref();
  } else {
    spawn('xdg-open', [url], { stdio: 'ignore', detached: true }).unref();
  }
}

function createStaticServer() {
  return http.createServer((req, res) => {
    const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
    let relPath = decodeURIComponent(reqUrl.pathname);
    if (relPath === '/') relPath = '/index.html';

    let filePath = path.resolve(DIST_DIR, '.' + relPath);
    if (!filePath.startsWith(DIST_DIR)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }

    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      // SPA fallback
      filePath = path.join(DIST_DIR, 'index.html');
    }

    const ext = path.extname(filePath).toLowerCase();
    const mime = MIME_TYPES[ext] || 'application/octet-stream';
    const isHtml = ext === '.html';

    res.writeHead(200, {
      'Content-Type': mime,
      'Cache-Control': isHtml ? 'no-cache' : 'public, max-age=31536000, immutable',
    });
    fs.createReadStream(filePath).pipe(res);
  });
}

function listenOnAvailablePort(server, startPort, maxAttempts = 20) {
  return new Promise((resolve, reject) => {
    let attempt = 0;
    const tryListen = (port) => {
      const onError = (err) => {
        if (err.code === 'EADDRINUSE' && attempt < maxAttempts) {
          attempt += 1;
          tryListen(port + 1);
        } else {
          reject(err);
        }
      };
      server.once('error', onError);
      server.listen(port, '127.0.0.1', () => {
        server.removeListener('error', onError);
        resolve(port);
      });
    };
    tryListen(startPort);
  });
}

async function main() {
  const { noOpen, port: preferredPort } = parseArgs(process.argv.slice(2));
  ensureBuilt();

  const alreadyUp = await checkExistingInstance(preferredPort);
  if (alreadyUp) {
    const url = `http://localhost:${preferredPort}`;
    console.log(`[Orpheus] 服务已在运行：${url}`);
    if (!noOpen) {
      openBrowser(url);
    }
    return;
  }

  const server = createStaticServer();
  const actualPort = await listenOnAvailablePort(server, preferredPort);
  const url = `http://localhost:${actualPort}`;

  console.log('====================================================');
  console.log('  Orpheus · 简谱视唱工坊 已启动');
  console.log(`  访问地址: ${url}`);
  console.log('  提示: 请保持此窗口开启；关闭窗口即可停止服务。');
  console.log('====================================================');

  if (!noOpen) {
    openBrowser(url);
  }
}

main().catch((err) => {
  console.error('[Orpheus] 启动失败:', err);
  process.exit(1);
});
