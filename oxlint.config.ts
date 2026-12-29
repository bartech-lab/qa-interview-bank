// The rules that the code here has to pass: npm run lint. An exception stands in the line above, for one rule, with its reason:
//   // oxlint-disable-next-line <rule> -- <reason>
import { defineConfig, type OxlintConfig } from 'oxlint';

type Rules = NonNullable<OxlintConfig['rules']>;

const on = (...names: string[]) => Object.fromEntries(names.map((name) => [name, 'error' as const]));
const off = (...names: string[]) => Object.fromEntries(names.map((name) => [name, 'off' as const]));

// CSS locators are allowed: much of what the tests look at has no role or no name.
const playwright: Rules = {
  ...on(
    ...[
      'no-element-handle', 'no-eval', 'no-focused-test', 'no-force-option', 'no-networkidle', 'no-page-pause', 'no-wait-for-navigation', 'no-wait-for-selector',
      'missing-playwright-await', 'no-unsafe-references', 'no-unused-locators', 'no-useless-await', 'no-useless-not', 'no-unnecessary-assertions', 'valid-expect',
      'prefer-locator', 'prefer-native-locators', 'no-standalone-expect', 'no-commented-out-tests', 'require-annotation-reason',
      'no-duplicate-hooks', 'no-duplicate-slow', 'no-identical-title', 'no-nested-step', 'max-nested-describe', 'prefer-hooks-in-order', 'prefer-hooks-on-top',
      'valid-describe-callback', 'valid-title', 'valid-test-tags',
    ].map((name) => `playwright/${name}`),
  ),
  'playwright/no-skipped-test': ['error', { allowConditional: true }],
  'playwright/expect-expect': ['error', { assertFunctionNames: ['headingInView', 'look'], assertFunctionPatterns: ['^(expect|assert|check)'] }],
};

// lint/own-tests.js: what each of these is about stands beside it.
const own: Rules = {
  ...on(
    ...[
      'clock-paused', 'context-in-fixture', 'exact-text', 'foreach-async', 'no-late-wait', 'no-test-id', 'no-throw-in-poll', 'no-to-pass',
      'page-decides', 'stale-disable-comment', 'tautological-expect',
    ].map((name) => `own/${name}`),
  ),
  'own/no-expect-in-helper': ['error', { only: 'class' }],
};

export default defineConfig({
  categories: { correctness: 'off' },
  plugins: ['typescript'],
  jsPlugins: ['eslint-plugin-playwright', { name: 'own', specifier: './lint/own-tests.js' }],
  env: { browser: true, node: true },
  options: { typeAware: true, reportUnusedDisableDirectives: 'error' },
  settings: { playwright: { globalAliases: { test: ['testWithSite', 'testWithProfile'] } } },
  // The build fills in the placeholders of data.js and sw.js, so they are no JavaScript yet.
  ignorePatterns: ['**/node_modules/**', 'dist/**', 'vendor/**', 'src/js/data.js', 'src/sw.js'],
  rules: {
    ...on(
      'array-callback-return', 'no-async-promise-executor', 'no-alert', 'no-cond-assign', 'no-constant-binary-expression', 'no-constant-condition', 'no-dupe-else-if',
      'no-dupe-keys', 'no-eval', 'no-fallthrough', 'no-func-assign', 'no-global-assign', 'no-implied-eval', 'no-misleading-character-class', 'no-new-func',
      'no-script-url', 'no-self-compare', 'no-template-curly-in-string', 'no-unreachable', 'no-unreachable-loop', 'no-unsafe-finally', 'no-unsafe-optional-chaining',
      'no-useless-assignment', 'no-useless-catch', 'no-useless-escape', 'preserve-caught-error', 'use-isnan', 'valid-typeof',
      'typescript/await-thenable', 'typescript/no-array-delete', 'typescript/no-for-in-array', 'typescript/only-throw-error',
    ),
    eqeqeq: ['error', 'always', { null: 'ignore' }],
    'no-empty': ['error', { allowEmptyCatch: true }],
    'no-redeclare': ['error', { builtinGlobals: false }],
    'no-unused-expressions': ['error', { allowTernary: true, allowShortCircuit: true }],
    'no-unused-vars': ['error', { vars: 'all', args: 'after-used', caughtErrors: 'none', ignoreRestSiblings: true, varsIgnorePattern: '^_', argsIgnorePattern: '^_' }],
    'typescript/no-base-to-string': ['error', { ignoredTypeNames: ['File', 'ArrayBuffer'] }],
    'typescript/no-floating-promises': 'error',
    'typescript/no-misused-promises': ['error', { checksVoidReturn: false }],
    'typescript/switch-exhaustiveness-check': ['error', { considerDefaultExhaustiveForUnions: true }],
  },
  overrides: [
    { files: ['tests/**/*.ts'], rules: { ...playwright, ...own, ...off('no-eval', 'no-new-func') } }, // a test reads the names of the page's script with eval
    { files: ['tests/**/*.spec.ts'], rules: off('own/no-expect-in-helper') },
    { files: ['tests/sql.spec.ts'], rules: off('playwright/no-standalone-expect') }, // it makes its tests with a function of its own
    { files: ['playwright.config.ts'], rules: on('own/no-global-retries') },
    { files: ['src/js/**'], rules: off('no-unused-vars', 'typescript/no-floating-promises') }, // the page calls these functions from its HTML, and boot() and the views start work that nothing waits for
    { files: ['src/js/run.js'], rules: off('no-eval', 'no-new-func', 'typescript/no-base-to-string') }, // runs the code that a visitor types
  ],
});
