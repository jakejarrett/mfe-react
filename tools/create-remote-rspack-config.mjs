import path from 'node:path';
import { ModuleFederationPlugin } from '@module-federation/enhanced/rspack';

export function createRemoteRspackConfig({ directory, name, port, mode }) {
  return {
    context: directory,
    entry: {},
    output: {
      path: path.resolve(directory, `../../dist/apps/${name.replace('_remote', '')}`),
      publicPath: 'auto',
      clean: true,
      uniqueName: name,
    },
    devtool: mode === 'production' ? 'source-map' : 'cheap-module-source-map',
    devServer: {
      port,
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
                  transform: { react: { runtime: 'automatic', development: mode !== 'production' } },
                },
              },
            },
          ],
        },
      ],
    },
    plugins: [
      new ModuleFederationPlugin({
        name,
        filename: 'remoteEntry.js',
        manifest: true,
        dts: false,
        exposes: { './lifecycle': './src/lifecycle.tsx' },
        shared: {
          react: { singleton: true, requiredVersion: '^19.1.0' },
          'react-dom': { singleton: true, requiredVersion: '^19.1.0' },
        },
      }),
    ],
  };
}
