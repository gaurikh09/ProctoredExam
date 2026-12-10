import { readFileSync } from 'node:fs';
export const assetTypes = {
  '/index.html': 'text/html; charset=utf-8',
  '/styles.css': 'text/css; charset=utf-8',
  '/app.js': 'text/javascript; charset=utf-8'
};
export function readAssets() {
  return Object.fromEntries(Object.entries(assetTypes).map(([path, type]) => [path, {
    type, body: readFileSync(new URL('./public' + path, import.meta.url), 'utf8')
  }]));
}
