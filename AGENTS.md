# AGENTS.md

Rules for people and AI agents working on Fedo. Electron + Vite, npm. The renderer is TypeScript; `electron/` is JavaScript.

These rules apply to every line you write or change. Older code does not follow all of them yet: do
not rewrite code you were not asked to touch.

## Before you finish

`npm run lint`, `npm run check-types`, `npm run build` and `npm run test:unit` must pass, and so must the files
in `tests/app` that touch what you changed. The whole of `npm test` takes over ten minutes: Check runs it on
every pull request, and nothing is merged before it is green. Run it yourself when a change reaches
everywhere (Electron, saving, how Markdown is read or written). Do not weaken a lint rule or a
`tsconfig` option, and do not take a file out of the strict list, to make them pass. Also try what you
changed in the app (`npm start`).

## Tests

- `tests/unit` holds pure modules, `tests/app` the built app itself, driven by `playwright-core`
  (`tests/helpers/app.mjs`). On Linux without a screen: `xvfb-run -a npm test`. One file, after a build:
  `xvfb-run -a node --test tests/app/links.test.mjs`.
- A bug fix comes with a test that fails without it, named after its issue: `… (#142)`.
- `tests/app/markdown.test.mjs` guards the file: whatever is on the page has to be there after saving and
  opening again. Anything that changes how Markdown is read or written gets a case there.

## Structure

- One file, one job. `app.ts` is already too big: new features go in their own module, and when you
  change a self-contained part of `app.ts`, consider moving it out first (in a separate commit).
- Pure logic (text, matching, colours) lives apart from the DOM and from app state.
- Constants and lists with meaning get a name and one home (`default-settings.ts`, `theme-catalog.ts`).
- Search before you write a helper. The second use of the same code becomes one named function.
- The page talks to Electron only through `window.api`: a new method goes in `preload.js`, its handler
  in `electron/`, its type in `globals.d.ts`, and a stand-in in `shim.ts` if the browser run needs it.

## Code

- Small functions with one job, early returns, clear names. File names in `kebab-case`.
- A refactor does not change behaviour. If you spot a bug on the way, report it and fix it separately.

## TypeScript

New renderer code is TypeScript. Import specifiers end in `.js` (`./ui.js` is `ui.ts`).

| Config | Checks | Level |
| --- | --- | --- |
| `tsconfig.json` | every renderer module | not strict yet |
| `tsconfig.strict.json` | the files it lists | `strict`, `noUncheckedIndexedAccess`, type-aware lint |
| `tsconfig.electron.json` | everything in `electron/` | JavaScript with `checkJs` |

New files in `electron/` go in `tsconfig.electron.json`; `main.js` only puts them together. New pure modules go in the strict list. When a file
becomes clean, add it; never remove one.

- Type every parameter, even where the compiler does not ask for it (files that are not strict yet).
- No `any`, `@ts-ignore` or `!`. Narrow with a check or a small guard (see `dom.ts`) instead of `as`.
- Ids are branded types in `ids.ts`: create them with its `new…Id()` functions or `XId.parse()`, and
  never pass one kind where another is expected. A new kind of id gets its own brand there.
- Validate data that comes from outside (files, storage, network, IPC) before you use it.
- No `enum` or `namespace`: use unions and `as const`.
- One source of truth: derive a type from its value (`keyof typeof X`, `(typeof X)[number]`) and never
  write the same union twice.
- Shapes used by more than one module live in `types.ts`, `fedora-types.ts` or `imgedit-types.ts`.
- Do not give a local variable the name of an imported function (`t`, `tr`): it once broke the
  assistant's Accept button.

## Lint

`eslint.config.mjs` allows no warnings. `npm run lint:fix` fixes what it can.

- `===` (`== null` is fine), `const` over `let`, no `var`, object shorthand, no `else` after `return`.
- `console.info`, `warn` and `error` only.
- Imports at the top, no duplicate or circular imports, `import type` for types.
- No unused variables (prefix with `_` when one must stay). Empty blocks only in `catch {}`.
- Strict files also: no floating promises, no unnecessary conditions, exhaustive `switch`, no shadowed
  names.
- Never disable a rule without a reason: `// eslint-disable-next-line <rule> -- <why>`. No file-wide
  disables.

## Comments

- Default: none. Clear names and small functions explain the code.
- Write one only for something non-obvious, in one or two lines, saying why and not what.
- Exports shared between files get JSDoc (`/** */`).

## Git

Conventional Commits (`feat:`, `fix:`, `refactor:`, `chore:`, `docs:`). Commit `package-lock.json` with
dependency changes. A new `version` in `package.json` pushed to `main` publishes a release.
Work is tried out in betas first: `3.8.0-beta.1`, `3.8.0-beta.2`, … are published as pre-releases, for those who
turned beta versions on. `3.8.0` follows once they are fine, and goes to everyone.
