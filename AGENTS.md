# Repository Guidelines

## Project Structure & Module Organization
`app/` holds the Next.js App Router entry points and the API routes. Screens live in `components/`, browser hooks in `hooks/`, and everything else in `lib/`. Code under `lib/server/` imports `server-only` and must never reach the client. Sticker colors are in `tailwind.config.ts` and each has one meaning; the neutrals that flip for dark mode are in `app/globals.css`. Components use those names, never hex values (`icon-art.tsx` is the exception). See the README for a file map.

Three rules hold the design together:
- The model supplies evidence, never totals, fees, profit or verdicts. Those are computed in `lib/pricing.ts`.
- A comp found online counts toward a price only when `lib/evidence.ts` marks it as sourced.
- Every route that spends money calls `requireSession()` first.

## Build, Test, and Development Commands
Use `pnpm` by default because `pnpm-lock.yaml` is committed.

- `pnpm install` installs dependencies.
- `pnpm dev` starts the local app at `http://localhost:3000`.
- `pnpm build` creates a production build and catches integration issues.
- `pnpm start` serves the production build locally.
- `pnpm lint` runs ESLint with the Next.js rules.
- `pnpm typecheck` runs `tsc --noEmit` with strict TypeScript settings.
- `pnpm test` runs the Vitest suite in `tests/`.

## Coding Style & Naming Conventions
This repo is TypeScript-first with `strict: true` and the `@/*` import alias. Match the existing style in `lib/pricing.ts` and `components/item-view.tsx`: 2-space indentation, semicolons, single quotes, and clear helper extraction for non-trivial UI or prompt logic. Use `PascalCase` for React components, `camelCase` for functions and variables, and `UPPER_SNAKE_CASE` for shared constants. Keep server-only secrets out of client components.

## Testing Guidelines
`pnpm typecheck`, `pnpm lint`, `pnpm test` and `pnpm build` must pass for every change. Tests never call xAI: `tests/api.test.ts` stubs `fetch` with replies in the Responses API shape. Changes to pricing, evidence or access checks need a test that fails without the change. For UI work, also try the flow at phone width, especially photo upload, a scan that fails, and reloading the page.

## Commit & Pull Request Guidelines
The current history uses Conventional Commits (`feat: ...`), so continue with prefixes like `feat:`, `fix:`, and `chore:`. Keep commits focused and descriptive. Pull requests should explain the user-visible change, note any env or API impacts, link the related issue if one exists, and include screenshots or short recordings for UI changes.

## Security & Configuration Tips
Store secrets in `.env.local`; never commit real API keys. `.env.example` lists every variable. Keep xAI access in server routes only and preserve the current boundary where the browser never receives the raw API key.
