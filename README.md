# React + TypeScript + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

## CLI watch

The `watch` CLI supports two reporters:

- `subs` (default): subtitle checks; use `--balance` to include `CPS_BALANCE`
- `dramas`: subtitle checks with a 50-character limit
- `news`: number style checks (limited for now)

Example:

```sh
node src/cli/watch.ts path/to/file.txt --type subs --balance
```

If you prefer `npx tsx`:

```sh
npx tsx src/cli/watch.ts path/to/file.txt --type subs --balance
```

One-shot fill (reads TSV from stdin and a paragraph from `-t/--text` or clipboard):

```sh
printf '00:00:01:00\t00:00:02:00\tMarker\n00:00:02:00\t00:00:03:00\tMarker\n' \
  | npx tsx src/cli/fillSubs.ts -t "He said that it was over."
```

Baseline comparison (timestamps + source text):

```sh
node src/cli/watch.ts path/to/file.txt --type subs --baseline path/to/original.txt
```

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Babel](https://babeljs.io/) (or [oxc](https://oxc.rs) when used in [rolldown-vite](https://vite.dev/guide/rolldown)) for Fast Refresh
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/) for Fast Refresh

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend updating the configuration to enable type-aware lint rules:

```js
export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      // Other configs...

      // Remove tseslint.configs.recommended and replace with this
      tseslint.configs.recommendedTypeChecked,
      // Alternatively, use this for stricter rules
      tseslint.configs.strictTypeChecked,
      // Optionally, add this for stylistic rules
      tseslint.configs.stylisticTypeChecked,

      // Other configs...
    ],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.node.json', './tsconfig.app.json'],
        tsconfigRootDir: import.meta.dirname,
      },
      // other options...
    },
  },
])
```

You can also install [eslint-plugin-react-x](https://github.com/Rel1cx/eslint-react/tree/main/packages/plugins/eslint-plugin-react-x) and [eslint-plugin-react-dom](https://github.com/Rel1cx/eslint-react/tree/main/packages/plugins/eslint-plugin-react-dom) for React-specific lint rules:

```js
// eslint.config.js
import reactX from 'eslint-plugin-react-x'
import reactDom from 'eslint-plugin-react-dom'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      // Other configs...
      // Enable lint rules for React
      reactX.configs['recommended-typescript'],
      // Enable lint rules for React DOM
      reactDom.configs.recommended,
    ],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.node.json', './tsconfig.app.json'],
        tsconfigRootDir: import.meta.dirname,
      },
      // other options...
    },
  },
])
```
## Browser regression tests

`npm test` runs the regular Vitest suite without launching a browser.
To run the separate headless Chromium tests, install the browser once with
`npx playwright install chromium --only-shell`, then run `npm run test:e2e`.
On Linux, if Chromium reports missing system libraries, use
`npx playwright install --with-deps chromium --only-shell` for setup.
