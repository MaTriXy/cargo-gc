// Vite imports `?raw` files as text; teach Bun's test runner the same.
import { plugin } from 'bun';
import { readFile } from 'node:fs/promises';

plugin({
  name: 'raw text',
  setup(build) {
    build.onLoad({ filter: /\.md$/ }, async (args) => ({
      contents: `export default ${JSON.stringify(await readFile(args.path, 'utf8'))}`,
      loader: 'js',
    }));
    build.onResolve({ filter: /\?raw$/ }, (args) => ({
      path: new URL(args.path.replace(/\?raw$/, ''), `file://${args.importer}`).pathname,
    }));
  },
});
