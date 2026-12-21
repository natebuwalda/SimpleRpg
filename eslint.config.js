import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from '@simple-rpg/lint';

export default defineConfig([
  globalIgnores(['dist/', '.superpowers/', 'test-results/', 'playwright-report/']),
  js.configs.recommended,
  {
    files: ['**/*.ts'],
    extends: [tseslint.configs.recommended],
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { args: 'all', argsIgnorePattern: '^_', varsIgnorePattern: '^_$', ignoreRestSiblings: true },
      ],
      '@typescript-eslint/consistent-type-imports': [
        'error',
        { fixStyle: 'inline-type-imports', disallowTypeAnnotations: false },
      ],
    },
  },
  ...['game', 'application'].map((layer) => ({
    files: ['src/' + layer + '/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            'phaser',
            '**/view/**',
            '**/presentation/**',
            '**/infrastructure/**',
            ...(layer === 'game' ? ['**/application/**'] : []),
          ],
        },
      ],
    },
  })),
  {
    files: ['scripts/**/*.mjs'],
    languageOptions: {
      globals: {
        console: 'readonly',
        process: 'readonly',
        URL: 'readonly',
        localStorage: 'readonly',
        window: 'readonly',
        Image: 'readonly',
        Storage: 'readonly',
      },
    },
    rules: { 'no-unused-vars': ['error', { ignoreRestSiblings: true }] },
  },
  {
    files: ['src/**/*.ts'],
    rules: {
      complexity: ['error', { max: 20, variant: 'modified' }],
    },
  },
]);
