// @ts-check
import js from '@eslint/js'
import globals from 'globals'
import jsxA11y from 'eslint-plugin-jsx-a11y'
import reactHooks from 'eslint-plugin-react-hooks'
import tseslint from 'typescript-eslint'

export default tseslint.config(
    { ignores: ['dist', 'node_modules', 'schema.d.ts', 'test-results', 'playwright-report'] },
    {
        files: ['**/*.{ts,tsx}'],
        extends: [
            js.configs.recommended,
            ...tseslint.configs.recommended,
            reactHooks.configs.flat['recommended-latest'],
            jsxA11y.flatConfigs.recommended,
        ],
        rules: {
            // Behaviour-relevant hook findings in existing components: fixed
            // when those components are reworked (with tests), then errors.
            'react-hooks/exhaustive-deps': 'warn',
            'react-hooks/set-state-in-effect': 'warn',
            'react-hooks/refs': 'warn',
            'react-hooks/incompatible-library': 'warn',
            'react-hooks/preserve-manual-memoization': 'warn',
            '@typescript-eslint/no-unused-vars': [
                'error',
                { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none' },
            ],
        },
        languageOptions: {
            ecmaVersion: 2022,
            globals: { ...globals.browser, ...globals.node },
        },
    },
    {
        // Accessibility findings in existing components: fixed in the
        // accessibility pass, then errors.
        files: ['src/**/*.tsx'],
        rules: Object.fromEntries(
            Object.keys(jsxA11y.flatConfigs.recommended.rules).map((rule) => [rule, 'warn']),
        ),
    },
    {
        // Playwright and Vite config run in Node and talk to untyped APIs.
        files: ['e2e/**/*.ts', 'vite.config.ts'],
        rules: { '@typescript-eslint/no-explicit-any': 'off' },
    },
)
