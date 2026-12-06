// Code checks: `npm run lint`. JavaScript recommended rules, React JSX usage and the rules of hooks.
import js from '@eslint/js';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

export default [
  { ignores: ['dist/', 'dist-artifact/', 'artifact/', 'node_modules/', 'src-tauri/', '.agents/', '.claude/', '.codegraph/', '.taste-skill/', '.playwright-cli/'] },
  js.configs.recommended,
  {
    files: ['**/*.{js,jsx,mjs}'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      parserOptions: { ecmaFeatures: { jsx: true } },
      globals: { ...globals.browser },
    },
    plugins: { react, 'react-hooks': reactHooks },
    settings: { react: { version: '18.3' } },
    rules: {
      'react/jsx-uses-vars': 'error',
      'react/jsx-uses-react': 'error',
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      'no-empty': ['error', { allowEmptyCatch: true }],
      'no-unused-vars': ['warn', { caughtErrors: 'none', ignoreRestSiblings: true }],
    },
  },
  // Build scripts, configuration, tests and the site server run in Node.
  {
    files: ['*.config.js', '*.mjs', '**/*.test.js', 'server/**/*.js'],
    languageOptions: { globals: { ...globals.node } },
  },
];
