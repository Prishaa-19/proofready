# ProofReady agent instructions

## 1. Project

ProofReady is a web app for salaried employees in India.
It helps users prepare investment proofs for Tax Year 2026–27 under the Income-tax Act, 2025.
It captures declarations, checks user-confirmed facts and highlights missing or mismatched proofs.
It helps match Form 16/Form 130 against AIS and Form 26AS/Form 168.
This tool is not tax advice.

## 2. Repo map

| Path | Purpose |
|---|---|
| `apps/web` | Next.js app. |
| `packages/rules` | Rules engine and versioned tax rules. |
| `packages/extract` | PDF text, local OCR and field extraction. |
| `supabase/migrations` | Database schema and row-level security migrations. |
| `samples/synthetic` | Synthetic sample documents and test data. |
| `docs` | Research, product specification, architecture decisions and planning. |
| `evidence` | Work, model and reasoning-effort evidence log. |

## 3. Commands

Run these commands from the repository root with Node.js 24 and pnpm 10.32.1 (pinned in `package.json`):

| Command | Purpose |
|---|---|
| `pnpm install --frozen-lockfile` | Install all workspace dependencies using the committed lockfile. |
| `pnpm dev` | Start the Next.js app at http://localhost:3000. |
| `pnpm build` | Build the web app and both TypeScript packages. |
| `pnpm test` | Run offline workspace unit tests once. |
| `pnpm test:integration` | After `pnpm build`, run live Supabase/HTTP isolation tests with `apps/web/.env.local`; missing credentials skip in CI. |
| `pnpm lint` | Lint repository JavaScript and TypeScript with zero warnings allowed. |
| `pnpm typecheck` | Generate Next.js route types and check all three packages without emitting JavaScript. |
| `pnpm seed:demo` | Generate missing local demo credentials privately, then reset only the administrator-marked shared synthetic account and its files. Requires local Supabase credentials; never use a personal account. |

On Windows PowerShell, use `pnpm.cmd` in place of `pnpm` if script execution policy blocks the PowerShell shim.

## 4. Conventions

- Use TypeScript strict mode.
- Do not use `any`; use explicit types or validate `unknown` values.
- Store amounts in paise as whole numbers and use integer arithmetic.
- All metadata reads and writes go through server code. File bytes may use server-authorised signed URLs: single-path uploads and 60-second downloads. Direct user-JWT Storage API calls are denied.
- Before issuing an upload URL, the server verifies the logged-in user and owned tax year, creates a pending documents row and chooses the exact `userId/taxYearId/documentId.ext` path. Supabase upload URLs last two hours, with upsert disabled. The server verifies actual type, size (up to 10 MB) and hash before marking a file uploaded. Download URLs last 60 seconds; signing, listing, metadata changes and deletion remain server-only.

## 5. Hard rules

- Never commit secrets or real personal documents.
- Every tax rule needs an official source link and a table test.
- Every database table needs row-level security and a test for it.
- The rules engine reads only user-confirmed values.
- Never collect or store Aadhaar.
- Scans are read with local OCR; the AI receives text only.

## 6. Definition of done

- Tests pass.
- Typecheck is clean.
- Self-review the diff.
- Add a row to `evidence/log.md`.

## 7. Reasoning effort policy

- **Low:** boilerplate, config, styling, copy and renaming.
- **Medium:** normal features, tests, refactors and docs.
- **High:** tax-rule logic, security and data access, extraction schemas, Form 16 matching and hard bugs.
- If a task fails twice at one level, retry one level higher and log it as a misfire in `evidence/log.md`.

## 8. Commit format

`type(scope): message [stage:name]`
