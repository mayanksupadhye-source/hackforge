import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const root = path.resolve(__dirname, '..');

const src = path.join(root, 'node_modules', 'lucide', 'dist', 'umd', 'lucide.min.js');
const destDir = path.join(root, 'public', 'vendor');
const dest = path.join(destDir, 'lucide.min.js');

fs.mkdirSync(destDir, { recursive: true });
fs.copyFileSync(src, dest);
console.log('[HACKFORGE] Copied lucide.min.js to public/vendor/lucide.min.js');
