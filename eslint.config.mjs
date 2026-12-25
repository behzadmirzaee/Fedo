import { readFileSync } from 'node:fs';
import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import { createTypeScriptImportResolver } from 'eslint-import-resolver-typescript';
import { importX } from 'eslint-plugin-import-x';
import globals from 'globals';
import tseslint from 'typescript-eslint';

// tsconfig.strict.json is the one list of strict files; the type-aware rules follow it.
const strictFiles = JSON.parse(readFileSync(new URL('tsconfig.strict.json', import.meta.url), 'utf8'))
  .files.filter((file) => !file.endsWith('.d.ts'));

const unusedVars = { argsIgnorePattern: '^_', varsIgnorePattern: '^_', ignoreRestSiblings: true, caughtErrors: 'none' };

export default defineConfig([
  globalIgnores(['dist/**', 'release/**']),
  js.configs.recommended,

  { files: ['renderer/**/*.ts'], languageOptions: { globals: globals.browser } },
  { files: ['electron/**/*.js', 'build/**/*.js'], languageOptions: { sourceType: 'commonjs', globals: globals.node } },
  // a preload script that draws on a canvas
  { files: ['electron/telegram/shrink-preload.js'], languageOptions: { globals: globals.browser } },
  { files: ['*.mjs'], languageOptions: { globals: globals.node } },
  // tests run in Node, with functions that run in the page
  { files: ['tests/**/*.mjs'], languageOptions: { globals: { ...globals.node, ...globals.browser } } },

  {
    plugins: { 'import-x': importX },
    // the plugin has to parse the imported .ts files too, or no-cycle silently skips them
    settings: {
      ...importX.flatConfigs.typescript.settings,
      'import-x/resolver': undefined,
      'import-x/resolver-next': [createTypeScriptImportResolver({ project: './tsconfig.json' })],
    },
    rules: {
      eqeqeq: ['error', 'always', { null: 'ignore' }],
      'no-var': 'error',
      'prefer-const': 'error',
      'object-shorthand': 'error',
      'no-else-return': 'error',
      'no-console': ['error', { allow: ['info', 'warn', 'error'] }],
      'no-warning-comments': ['error', { terms: ['todo!', 'fixme'], location: 'start' }],
      'no-unused-vars': ['error', unusedVars],
      // `catch {}` is used on purpose around optional browser and file APIs
      'no-empty': ['error', { allowEmptyCatch: true }],
      // the Persian/Arabic ranges contain U+FEFF literally
      'no-irregular-whitespace': ['error', { skipRegExps: true }],

      'import-x/first': 'error',
      'import-x/no-cycle': 'error',
      'import-x/no-duplicates': 'error',
      'import-x/no-self-import': 'error',
    },
  },

  // every TypeScript file: no `any`, no `@ts-ignore`, type-only imports marked as such
  {
    files: ['**/*.ts'],
    extends: [tseslint.configs.recommended],
    rules: {
      'no-unused-vars': 'off',
      '@typescript-eslint/no-unused-vars': ['error', unusedVars],
      '@typescript-eslint/consistent-type-imports': ['error', { disallowTypeAnnotations: false }],
      // `ready && run()` is the existing style for optional calls
      '@typescript-eslint/no-unused-expressions': ['error', { allowShortCircuit: true, allowTernary: true }],
      '@typescript-eslint/no-non-null-assertion': 'error',
    },
  },

  // strict files additionally get the rules that read type information
  {
    files: strictFiles,
    extends: [tseslint.configs.strictTypeChecked],
    languageOptions: { parserOptions: { project: './tsconfig.strict.json', tsconfigRootDir: import.meta.dirname } },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', unusedVars],
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
      '@typescript-eslint/no-shadow': 'error',
    },
  },
]);
