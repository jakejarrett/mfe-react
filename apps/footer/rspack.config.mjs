import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRemoteRspackConfig } from '../../tools/create-remote-rspack-config.mjs';

const directory = path.dirname(fileURLToPath(import.meta.url));
export default (_env, argv) =>
  createRemoteRspackConfig({ directory, name: 'footer_remote', port: 4204, mode: argv.mode });
