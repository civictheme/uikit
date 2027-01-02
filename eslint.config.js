import js from '@eslint/js';
import globals from 'globals';
import importNewlines from 'eslint-plugin-import-newlines';

const customGlobals = {
  BACKGROUNDS: 'readonly',
  ICONS: 'readonly',
  LOGOS: 'readonly',
  SCSS_VARIABLES: 'readonly',
  Set: 'readonly',
  dom: 'readonly',
  assertUniqueCssClasses: 'readonly',
  global: 'readonly',
  __dirname: 'readonly',
  __filename: 'readonly',
};

export default [
  {
    ignores: [
      '**/node_modules/**',
      '**/vendor/**',
      '**/storybook-static/**',
      '**/dist/**',
      '**/*.min.js',
      '**/*.helpers.js',
      '**/*.utils.js',
      '**/collapsible.test.js',
      'build/**',
      'tools/sdc/**',
      'tools/visual-diff/screenshots/**',
    ],
  },

  js.configs.recommended,

  {
    plugins: {
      'import-newlines': importNewlines,
    },
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: {
        ...globals.browser,
        ...globals.es2021,
        ...globals.jest,
        ...customGlobals,
      },
    },
    rules: {
      'func-names': 'off',
      'guard-for-in': 'off',
      'max-len': ['error', { code: 10000, comments: 80 }],
      'no-continue': 'off',
      'no-nested-ternary': 'off',
      'no-new': 'off',
      'no-param-reassign': 'off',
      'no-plusplus': 'off',
      'no-restricted-syntax': 'off',
      'object-curly-newline': ['error', { ImportDeclaration: 'never' }],
      quotes: ['error', 'single', { avoidEscape: true, allowTemplateLiterals: true }],
      strict: 'off',
      'import-newlines/enforce': ['error', { items: 100, forceSingleLine: true, 'max-len': 10000 }],
      'no-useless-assignment': 'off',
      'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none' }],
      'no-bitwise': 'error',
      'no-console': 'error',
      'no-use-before-define': 'error',
      'no-underscore-dangle': 'error',
      'no-caller': 'error',
      'no-alert': 'error',
      'prefer-template': 'error',
      'new-cap': ['error', { capIsNew: false }],
    },
  },

  {
    files: ['tools/visual-diff/**/*.mjs', 'tools/scripts/**/*.js', 'packages/tokens/**/*.mjs', 'packages/colour-picker/**/*.mjs', 'packages/devtools/tests/**/*.mjs', 'packages/devtools-colours/tests/**/*.mjs'],
    languageOptions: {
      globals: {
        ...globals.node,
      },
    },
    rules: {
      'no-console': 'off',
    },
  },

  // Colours are defined in tokens/color.json. Component behaviour reads them
  // as custom properties. Stories and tests are outside this rule.
  {
    files: ['packages/*/components/**/*.js'],
    ignores: ['**/*.stories.js', '**/*.stories.data.js', '**/*.test.js'],
    rules: {
      'no-restricted-syntax': ['error', {
        selector: 'Literal[value=/^#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/]',
        message: 'Colours are defined in tokens/color.json. Read a custom property.',
      }, {
        selector: 'Literal[value=/^(rgb|hsl)a?\\(/]',
        message: 'Colours are defined in tokens/color.json. Read a custom property.',
      }],
    },
  },
];
