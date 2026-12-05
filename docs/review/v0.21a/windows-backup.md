# Windows backup and restore runbook

The source is the development project `zvwiiydzkfppjoljabby`. Run this as the project owner or a named database operator with approved custody of the backup. Use an encrypted disk with restricted Windows permissions and a separate encrypted backup location. Keep all database and provider secrets in the operator's secret manager.

## 1. Confirm the source before connecting

1. Open the development project in Supabase Dashboard. In SQL Editor, run [hosted-preflight.sql](hosted-preflight.sql) and save the aggregate results. An error, STOP, unexplained baseline difference, or pending object collision needs investigation. The expected history is 00100 and 00200 only. Confirm the Dashboard project ref separately, since a database name alone does not identify a Supabase project.
2. In **Authentication → Sign In / Providers**, check the required sign-in configuration. Review redirect URLs and SMTP as applicable and record only names and enabled states. Leave paid SMS and AI deferred. In **Storage**, compare buckets and object counts with the SQL results. Inventory any custom policies, triggers, extension dependencies and Edge Function variable names separately.
3. Identify the operator, the encrypted work drive and a quiet capture window. Coordinate a window without application writes or jobs. The CLI produces separate snapshots for different files. Counts alone cannot detect same-count updates, so confirm there was no intervening write activity and repeat if there is doubt.

## 2. Create the protected export

On a trusted Windows workstation, use Node.js 24 LTS, Docker Desktop running Linux containers, and PostgreSQL 17 client tools (`psql`). These commands use Supabase CLI **2.75.0**, whose `--db-url`, `--role-only`, `--data-only`, `--use-copy`, and `--schema` options were checked. Direct database authentication works without linking the CLI or supplying a Supabase management token.

In Supabase **Connect → Session pooler**, select the connection string on port 5432. Direct TLS access can be used where IPv6 or the applicable network permits it. Copy only the hostname from the selected pooler. Enter the database password in the masked prompt. Do not paste it into chat or run PowerShell transcription, shell tracing, or CLI debug/dry-run commands with a real database URL. The CLI URL is visible to sufficiently privileged local processes while it runs.

Open PowerShell. Replace the encrypted drive path if needed. The connect is restricted to the stated project by the pooler user name. Use the dashboard-provided hostname, without a URL prefix.

```powershell
$ErrorActionPreference = 'Stop'
$backupRoot = 'D:\KuralPrivateBackups'
$backup = Join-Path $backupRoot ('kural-dev-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
New-Item -ItemType Directory -Path $backup -Force | Out-Null
$project = 'zvwiiydzkfppjoljabby'
$poolHost = Read-Host 'Session pooler hostname'
if ($poolHost -notmatch '^[a-zA-Z0-9.-]+\.pooler\.supabase\.com$') { throw 'Use the Session pooler hostname from the development project Connect panel.' }
$securePassword = Read-Host 'Development database password' -AsSecureString
$secretPtr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)
try {
  $encoded = [uri]::EscapeDataString([Runtime.InteropServices.Marshal]::PtrToStringBSTR($secretPtr))
  $dbUrl = "postgresql://postgres.${project}:${encoded}@${poolHost}:5432/postgres?sslmode=require"
  function Export-KuralDatabaseFile([string]$Name, [string[]]$DumpFlags) {
    $outFile = Join-Path $backup $Name
    & npx.cmd --yes supabase@2.75.0 db dump --db-url $dbUrl --file $outFile @DumpFlags
    if ($LASTEXITCODE -ne 0 -or !(Test-Path -LiteralPath $outFile) -or (Get-Item $outFile).Length -eq 0) {
      throw "Backup stopped at $Name. Keep the incomplete folder private."
    }
  }
  Export-KuralDatabaseFile 'roles.sql' @('--role-only')
  Export-KuralDatabaseFile 'schema.sql' @()
  Export-KuralDatabaseFile 'data.sql' @('--data-only', '--use-copy')
  Export-KuralDatabaseFile 'history-schema.sql' @('--schema', 'supabase_migrations')
  Export-KuralDatabaseFile 'history-data.sql' @('--schema', 'supabase_migrations', '--data-only', '--use-copy')
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($secretPtr)
  Remove-Variable dbUrl, encoded, securePassword, secretPtr -ErrorAction SilentlyContinue
}
Get-ChildItem -Path $backup -Filter '*.sql' | Sort-Object Name | ForEach-Object {
  [pscustomobject]@{ File = $_.Name; Bytes = $_.Length; Sha256 = (Get-FileHash $_.FullName -Algorithm SHA256).Hash }
} | Export-Csv (Join-Path $backup 'sha256.csv') -NoTypeInformation
```

If a dump fails, keep the error private and inspect it locally. Follow current Supabase guidance for specific managed-object exclusions only after you identify affected objects and verify that their data is either unused or separately backed up. A partial dump is a blocked backup. Rerun the read-only preflight at the end of the quiet window and save the output. Keep a manifest with source ref, timestamp, operator, versions, file sizes, hash results, and coverage. Keep business data, SQL dumps, connection details and hashes of sensitive table contents out of Git and chat.

## 3. Verify contents and rehearse the restore

- In the protected folder, use `Select-String -Quiet` or a trusted local viewer to check for definitions and COPY statements for the expected app tables, Auth users and identities, roles, and CLI migration history. Inspect result flags and counts without printing actual rows. Confirm any custom schemas. If applications use Storage, copy object bytes separately through approved Storage tooling, then match inventory, sizes and checksums. Database metadata alone cannot recover objects.
- Before restoring, check every hash and size against the manifest.

```powershell
$manifest = Import-Csv (Join-Path $backup 'sha256.csv')
foreach ($entry in $manifest) {
  $path = Join-Path $backup $entry.File
  if (!(Test-Path -LiteralPath $path) -or (Get-Item $path).Length -ne [long]$entry.Bytes -or
      (Get-FileHash $path -Algorithm SHA256).Hash -ne $entry.Sha256) {
    throw "Backup integrity check failed for $($entry.File)"
  }
}
```

- Start a **new, disposable** local Supabase stack with PostgreSQL 17 and compatible Auth/Storage services. Use its local DB connection, with no link to the hosted project. Confirm the target hostname is loopback and inspect the stack identity before using `psql`. Keep the target isolated since it holds hosted data.
- Restore the CLI roles, schema and data in order. Use `psql -X -v ON_ERROR_STOP=1 --single-transaction` with the files. Include history schema *before* history data. If a clean target already has a history schema and table, compare definitions and confirm existing history is empty before using only the history data file. Stop on unexpected conflicts. Start over with a fresh isolated target after a failed or ambiguous restore. Never substitute the source connection.
Example for the common case where the verified disposable target has no migration-history table. Confirm the running Docker stack owns the port you enter. The password prompt is for the disposable database.

```powershell
$localPort = Read-Host 'Port of verified disposable Docker database, usually 54322'
if ($localPort -notmatch '^\d{4,5}$') { throw 'Invalid local port' }
& psql -X -W -h 127.0.0.1 -p $localPort -U postgres -d postgres -v ON_ERROR_STOP=1 --single-transaction `
    -f (Join-Path $backup 'roles.sql') -f (Join-Path $backup 'schema.sql') `
    -f (Join-Path $backup 'history-schema.sql') -f (Join-Path $backup 'data.sql') `
    -f (Join-Path $backup 'history-data.sql')
if ($LASTEXITCODE -ne 0) { throw 'Disposable restore failed. Stop and investigate.' }
```

- CLI data dumps can contain a restore-session replication setting for managed data. Use it only on the isolated target, then verify FK relationships explicitly because replication mode suppresses ordinary triggers in that session. Managed roles come from the target. Reconcile custom role access, grants and passwords separately.
- Compare exact artifact coverage, per-table counts, original records, foreign-key integrity, Auth user and identity links, role grants, RLS policies, business relationships and migration history. Use designated test identities to validate Auth and business isolation. Avoid local tests that send real emails, SMS or provider requests.
- Restore Storage bytes separately if needed. Review custom Auth and Storage definitions against the clean target and reapply reviewed differences. Managed configuration, API/JWT keys, redirect settings, SMTP credentials, Edge Function environment, scheduled jobs and Vault material need separate operator procedures. Old access tokens may need reauthentication. Verify non-exportable secrets and external keys can be securely reissued.
- Only after the restored baseline checks pass, run a CLI dry run and then migrations 003–012 on the **isolated restore**. Verify history and exercise transaction posting, recovery, ledger and stock reconciliation, invoices and cross-shop denial. Archive the signed-off restore report with the exact artifact.

[Supabase backup and restore guide](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore)
