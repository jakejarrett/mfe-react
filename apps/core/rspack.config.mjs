import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CopyRspackPlugin, HtmlRspackPlugin } from '@rspack/core';
import { ModuleFederationPlugin } from '@module-federation/enhanced/rspack';

const directory = path.dirname(fileURLToPath(import.meta.url));

export default (_env, argv) => ({
  context: directory,
  entry: './src/main.tsx',
  output: {
    path: path.resolve(directory, '../../dist/apps/core'),
    publicPath: 'auto',
    clean: true,
  },
  devtool: argv.mode === 'production' ? 'source-map' : 'cheap-module-source-map',
  devServer: {
    port: 4200,
    historyApiFallback: true,
    hot: true,
    headers: { 'Access-Control-Allow-Origin': '*' },
  },
  resolve: { extensions: ['.tsx', '.ts', '.jsx', '.js'] },
  module: {
    rules: [
      {
        test: /\.[jt]sx?$/,
        exclude: /node_modules/,
        use: [
          {
            loader: 'builtin:swc-loader',
            options: {
              jsc: {
                parser: { syntax: 'typescript', tsx: true },
                transform: { react: { runtime: 'automatic', development: argv.mode !== 'production' } },
              },
            },
          },
        ],
      },
      { test: /\.css$/, type: 'css' },
    ],
  },
  experiments: { css: true },
  plugins: [
    new HtmlRspackPlugin({ template: './index.html' }),
    new CopyRspackPlugin({
      patterns: [{ from: path.resolve(directory, '../../catalog/development.json'), to: 'remotes.json' }],
    }),
    new ModuleFederationPlugin({
      name: 'core',
      remotes: {},
      shared: {
        react: { singleton: true, requiredVersion: '^19.1.0' },
        'react-dom': { singleton: true, requiredVersion: '^19.1.0' },
      },
    }),
  ],
});
