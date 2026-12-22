import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));

const appRoot = resolve(__dirname, '..');

const envPath = resolve(appRoot, '.env');

const crawl4AiFetchPath = resolve(__dirname, 'crawl4ai-fetch.py');

const localVenvPython = resolve(appRoot, '.venv', 'bin', 'python');

export { __dirname, appRoot, envPath, crawl4AiFetchPath, localVenvPython };
