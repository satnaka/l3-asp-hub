import {createHash} from 'node:crypto';
import {readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';

// Generate the worker from the same build as the HTML. A new asset hash (or
// change to a stable reference file) always produces a new cache name.
export function offlineSimulator() {
  return {
    name: 'line3-offline',
    apply: 'build',
    enforce: 'post',
    transformIndexHtml() {
      return [{tag:'link', attrs:{rel:'manifest', href:'/manifest.webmanifest'}, injectTo:'head'}];
    },
    writeBundle({dir}, bundle) {
      const worker = readFileSync(new URL('./simulator-worker.js', import.meta.url), 'utf8');
      const files = ['index.html','line3.svg','manifest.webmanifest','reference/key-areas.pdf',
        'reference/mission-list.xlsx', ...Object.keys(bundle).filter(name => name.startsWith('assets/') && !name.endsWith('.map')).sort()];
      const hash = createHash('sha256').update(worker);
      for (const file of files) hash.update(file).update(readFileSync(join(dir,file)));
      const version = hash.digest('hex').slice(0,20);
      const html = join(dir,'index.html');
      writeFileSync(html, readFileSync(html,'utf8').replace('</head>', '<meta name="asp-build" content="'+version+'"></head>'));
      const paths = files.map(name => name === 'index.html' ? '/' : '/'+name);
      writeFileSync(join(dir,'sw.js'), 'const version = '+JSON.stringify(version)+', paths = '+JSON.stringify(paths)+';\n'+worker);
    }
  };
}
