import eslint from '@eslint/js';
import nx from '@nx/eslint-plugin';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['**/dist/**', '**/coverage/**', '**/.nx/**', '**/@mf-types/**'] },
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    plugins: {
      '@nx': nx,
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
      '@nx/enforce-module-boundaries': [
        'error',
        {
          allow: [],
          banTransitiveDependencies: true,
          depConstraints: [
            {
              sourceTag: 'type:remote',
              onlyDependOnLibsWithTags: ['type:platform-api', 'type:contract', 'type:design']
            },
            {
              sourceTag: 'type:host',
              onlyDependOnLibsWithTags: ['type:platform-api', 'type:contract', 'type:design']
            },
            {
              sourceTag: 'type:contract',
              onlyDependOnLibsWithTags: ['type:platform-api', 'type:contract']
            },
            {
              sourceTag: 'type:platform-api',
              onlyDependOnLibsWithTags: ['type:platform-api', 'type:contract']
            }
          ]
        }
      ]
    }
  },
  {
    files: ['apps/*/src/lifecycle.tsx'],
    rules: { 'react-refresh/only-export-components': 'off' }
  }
);
