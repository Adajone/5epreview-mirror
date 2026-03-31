// Simple static server for 5etools assets
const http = require('http');
const path = require('path');
const fs = require('fs');

const ROOTS = [
  path.join(__dirname, 'src'),
  path.join(__dirname, 'lib', '5etools'),
];
const PORT = process.env.PORT || 55326;

const mimeTypes = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.eot': 'application/vnd.ms-fontobject',
  '.otf': 'font/otf',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.xml': 'application/xml',
  '.webmanifest': 'application/manifest+json',
};

const server = http.createServer((req, res) => {
  let reqPath = decodeURIComponent(req.url.split('?')[0]);
  if (reqPath === '/') reqPath = '/index.html';
  // Only rewrite if the file does not exist in /src/
  function tryRewrite(originalPath, srcPrefix, libPrefix) {
    if (reqPath.startsWith(srcPrefix)) {
      const srcPath = path.join(__dirname, 'src', reqPath.slice('/src/'.length));
      if (!fs.existsSync(srcPath)) {
        reqPath = libPrefix + reqPath.slice(srcPrefix.length);
      }
    }
  }
  tryRewrite(reqPath, '/src/data/', '/lib/5etools/data/');
  tryRewrite(reqPath, '/src/prerelease/', '/lib/5etools/prerelease/');
  tryRewrite(reqPath, '/src/homebrew/', '/lib/5etools/homebrew/');
  tryRewrite(reqPath, '/src/search/', '/lib/5etools/search/');
  tryRewrite(reqPath, '/src/js/', '/lib/5etools/js/');
  (function tryRoots(i) {
    if (i >= ROOTS.length) {
      res.writeHead(404);
      return res.end('Not found');
    }
    const root = ROOTS[i];
    let relPath = reqPath;
    // If searching in lib/5etools, strip the /lib/5etools/ prefix
    if (root.endsWith('lib/5etools') && relPath.startsWith('/lib/5etools/')) {
      relPath = relPath.slice('/lib/5etools/'.length);
      if (!relPath) relPath = '/index.html';
    }
    // If searching in src, strip the /src/ prefix
    if (root.endsWith('src') && relPath.startsWith('/src/')) {
      relPath = relPath.slice('/src/'.length);
      if (!relPath) relPath = '/5epreview.html';
    }
    const filePath = path.join(root, relPath);
    if (!filePath.startsWith(root)) {
      res.writeHead(403);
      return res.end('Forbidden');
    }
    fs.stat(filePath, (err, stat) => {
      if (err || !stat.isFile()) {
        return tryRoots(i + 1);
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': mimeTypes[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });
  })(0);
});

server.listen(PORT, () => {
  console.log(`[5ePreview] Static server running at http://localhost:${PORT}/`);
});
