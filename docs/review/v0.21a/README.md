# V0.21A backup, restore and hosted deployment preparation

**Hosted backup and deployment are blocked.** The exact hosted backup has not been captured or restored. The successful synthetic rehearsal provides local evidence only. Existing project `zvwiiydzkfppjoljabby` was checked for read-only public endpoints. DNS prevented a response from the Auth settings and REST endpoints. The configured publishable credentials match the target and provide no privileged database access. Current counts, schema, live Auth provider settings, Storage contents and RLS therefore remain unverified. The owner’s earlier report is historical evidence only.

- [Read-only SQL Editor preflight](hosted-preflight.sql)
- [Windows backup and isolated restore runbook](windows-backup.md)

The last reported hosted baseline was PostgreSQL 17.12, three accounts, three shops, three memberships, two customers, no suppliers and two items. Recorded migration versions were `20261203000100` and `20261203000200`. Run the current preflight and investigate any changes before deciding which migrations are pending. The expected pending set from source is:

| Migration version | Intended change |
| --- | --- |
| 20261203000300 | Financial engine, posting and reversal rules, immutable ledger and stock effects |
| 20261203000400 | Business-scoped financial read models |
| 20261203000500 | Server-side transaction workspace and staged request recovery |
| 20261203000600 | Dashboard analytics |
| 20261203000700 | Detailed reports and low-stock thresholds |
| 20261203000800 | Inventory costing and report coverage |
| 20261203000900 | Voice settings and quotas |
| 20261203001000 | Sale invoices and shop logos |
| 20261203001100 | Shop preferences |
| 20261203001200 | Account settings and closure requests |

PostgreSQL major version 17 was used locally. Before release, reconcile the exact history, column definitions, Auth requirements, data constraints, grants, RLS policies, pending object collisions and Storage metadata with the hosted project. Later migrations add tables, views, indexes and defaults and replace functions or narrow posting permissions. Some runtime functions remove a logo at the owner's request or prune old voice quota rows. The synthetic upgrade did not delete or change preexisting application rows. Installing the financial engine on larger databases can take locks on existing catalog tables. Schedule a controlled window and stop on drift or unexpected lock contention.

## Local evidence

| Check | Result |
| --- | --- |
| Synthetic backup integrity | PASS. The test run used owner-only storage outside Git under `/tmp/kural-v021a/artifacts`. Separate PostgreSQL 17 roles, schema and data dumps passed SHA-256 verification. Migration history and synthetic GoTrue Auth data were included. Native PostgreSQL tools were used for this rehearsal. Supabase CLI 2.75.0 flags and synthetic dry-run scripts were independently inspected. |
| Restore | PASS. Restored into a separate PostgreSQL 17 instance. Schema dumps matched after removing per-run pg_dump restriction tokens. All nine baseline table fingerprints matched. Three Auth users, three identities, three shops, three memberships, three settings rows, two customers, no suppliers and two items were preserved. |
| Local upgrade | PASS. Applied 003–012 on the restored target and recorded each version with its migration in the same local transaction. Original row values remained present, Auth identities retained valid users, history contained all 12 versions and the new financial tables started empty. |
| SQL behavior | PASS. Local reporting, invoice preferences, voice permissions and ledger/stock reconciliation suites ran on the upgraded restore. |
| REST and Auth | PASS. GoTrue authenticated existing synthetic accounts from the restored data. Direct API checks passed tenant isolation, invoice and settings access, immutable records, posting and role boundaries. Financial API and recovery runs passed. |
| Browser and application regression | PASS. The financial browser suite ran against the restored and migrated target, covering transaction review, stock, expenses, ledgers, reversals, lost responses, concurrent tabs, shop isolation and responsive English/Tamil layouts. TypeScript, lint, 42 unit tests, 13 legacy assertions and the production build passed. Vite warned that the largest minified chunk was about 530 kB. |
| Preflight SQL | PASS locally. The read-only script returned all ten rows against a disposable V0.14 baseline with empty Storage fixture tables. Hosted Storage was not inspected. |
| Hosted coverage | BLOCKED. Storage content, managed settings, real credentials, artifact integrity and exact-source restore all require operator verification. |

## Configuration inventory

Vercel's existing project should use the `apps/web` root with Vite, Node 24.x, `npm ci`, `npm run build` and `dist`. Keep existing production settings and domains. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` only for the approved Preview target. Use the development email login flag `VITE_ENABLE_DEV_EMAIL_LOGIN=true` only for an approved private preview. Set `VITE_ENABLE_VOICE=false` while live voice is deferred. `VITE_SUPPORT_PHONE` and voice input bounds are optional. No privileged Supabase credential belongs in a browser build.

The `voice-draft` Supabase Edge Function, when enabled in a later phase, uses server-side Supabase URL, anon and service-role bindings, allowed app origin, request limits and an optional OpenAI provider. Its deployed configuration and secrets are separate from the database dump. Skip paid integrations for this phase. The repository stores shop logos in PostgreSQL `public.business_logos` and generates invoice PDFs in the browser. Hosted Storage could still contain operator-created objects, so inventory buckets and bytes separately.

## Future deployment order and approval gates

1. Confirm the project in Dashboard and run the read-only SQL preflight. Check Auth providers, redirect URLs and Storage. Stop on any unexplained mismatch.
2. The named operator takes the protected backup. Validate artifact coverage and checksums. Restore that exact artifact to a disposable compatible stack and confirm data, RLS, Auth, Storage requirements and history. Repeat 003–012 against this exact restored copy. Synthetic tests alone do not clear this gate.
3. Obtain explicit approval for the exact backup and restore results, hosted project, candidate commit and migration set. In the maintenance window, recapture read-only evidence and verify the CLI plan using `supabase db push --dry-run --db-url <development-url>` in the private operator terminal. Never run with include-all, roles or seed flags for this release. Stop if the plan differs from exactly 003–012. Refresh the backup and rehearse again if the verified artifact is no longer the approved baseline.
4. Only after approval, use the same private command without `--dry-run` against the approved development project. Verify history and policies after execution. Keep V0.14 running. If an earlier migration committed before a later failure, inspect the exact history boundary before any retry.
5. Obtain approval for the **existing Vercel project Preview**. Confirm Preview-scoped environment values and branch configuration, create a Preview deployment of the approved commit and leave the production alias in place. Validate protected access, English/Tamil, shop switching, CSV, preview and explicit posting, bill correction and recovery, stock, ledgers, reports and invoices against a designated test shop. Use separate authorized test users for isolation.
6. Complete physical Android/iOS installation and navigation, a native share handoff, and A4/thermal print testing. Production promotion is a separate decision after hosted acceptance.

## Rollback and recovery

If preview deployment or validation fails, keep the existing V0.14 deployment active and stop V0.20.3 writes. Determine whether failure is frontend-only, a partial migration, a permissions issue or data integrity loss. A frontend rollback does not remove posted records or revert the schema. Prefer a reviewed forward fix for committed database changes. For real data loss, preserve a copy of the current state, restore the approved artifact to another isolated database, reconcile transactions posted since the backup, and request explicit approval for the recovery target or cutover. Never reset or restore onto the existing hosted source during rehearsal, never delete posted transactions to reverse an upgrade, and never manually edit history simply to clear a CLI mismatch.

Candidate app baseline tested locally is `b7ea893`. No files in this directory authorize hosted writes or production deployment.
