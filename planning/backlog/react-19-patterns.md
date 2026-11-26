# Backlog: React 19 usage patterns in the admin app

Status: **not scheduled.** Written 2026-11-26 from a read-only survey of `apps/backend/src` (pattern search, a few files read, nothing run). The admin app already runs React 19 and mostly uses its patterns; no migration sweep is needed. The items below are small and optional.

Already in React 19 style, no work needed: no `forwardRef`, `propTypes`, `ReactDOM.render`, `findDOMNode` or string refs; refs are passed as plain props; `<title>` and `<meta>` are rendered in `src/app/App.tsx` and hoisted by React; `createRoot` with `StrictMode`; routes use `lazy` and `Suspense`.

- **`TimeField` class component.**
  - **What:** `apps/backend/src/components/forms/TimeField.tsx › TimeField` is the only class component and uses `static defaultProps`. React 19 still supports `defaultProps` on classes, so nothing is broken. Its only user is `apps/backend/src/modules/Events/forms/ModuleForm.tsx`.
  - **Clean-up:** rewrite as a function component with default parameters and `useState`, keeping the value-sync behaviour of `componentDidUpdate`. Cover the typing and cursor behaviour with a component test first.

- **Context provider syntax.**
  - **What:** `apps/backend/src/provider/ConfigContextProvider.tsx › ConfigContextProvider` renders `<ConfigContext.Provider>`.
  - **Clean-up:** render `<ConfigContext value={config}>` instead (React 19 form). Cosmetic. Leave `useContext` in `src/hooks/useConfig.ts` as is.

- **React Compiler trial (separate experiment).**
  - **What:** add `babel-plugin-react-compiler` through `@vitejs/plugin-react` so memoisation is applied automatically. Gains are modest (few manual `useMemo`/`useCallback`, no `memo()`); the likely beneficiaries are `AdminTable`, the map components and the forms.
  - **Risks:** the effects that run once on mount on purpose (the `biome-ignore lint/correctness/useExhaustiveDependencies` sites) and the imperative Leaflet and TipTap code. The compiler skips code it cannot optimise.
  - **Check:** full verification including the visual run and e2e before keeping it; drop it if behaviour or screenshots change.

Not recommended: `useActionState`, `useFormStatus`, `useOptimistic` and form `action=` overlap with react-hook-form and Apollo, which already own form and mutation state. Moving data loading to `use()` or Apollo's `useSuspenseQuery` would change the loading UX across the app and is a product decision, not a migration.
