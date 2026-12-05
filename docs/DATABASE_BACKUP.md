# Database backup and restore

The Supabase project is on the Free plan, which has no managed backups or PITR.
Until it moves to a paid plan, `.github/workflows/database-backup.yml` takes a nightly
encrypted logical backup (02:17 Asia/Ho_Chi_Minh) and keeps it for 30 days as a
GitHub Actions artifact. It can also be run on demand from the Actions tab
("Database backup" → "Run workflow").

What is backed up: schemas `public` (all operational data), `private` (helper state)
and `auth` (logins), via `pg_dump` custom format, verified with `pg_restore --list`,
then encrypted with [age](https://age-encryption.org). Storage is not included (the
project stores no files).

## One-time setup (owner)

1. **Create a key pair on your own computer** and keep the private key offline (password
   manager or encrypted USB). Without it no backup can be decrypted, by anyone.
   ```bash
   age-keygen -o lom-backup-key.txt     # prints: Public key: age1...
   ```
2. **Repository variable** `BACKUP_AGE_RECIPIENT` = the `age1...` public key
   (Settings → Secrets and variables → Actions → Variables).
3. **Repository secret** `SUPABASE_DB_URL` = the Supabase **Session pooler** connection
   string (Project Settings → Database → Connection string → Session pooler, port 5432),
   with the database password filled in. Do not use the direct `db.<ref>.supabase.co`
   host: GitHub runners have no IPv6.
4. Run the workflow once manually and check that an artifact `lom-db-backup-<run id>`
   appears. Until steps 2–3 are done, scheduled runs fail with a message naming the
   missing setting.

## Restore

```bash
# 1. Download the artifact from the workflow run and unzip it, then:
sha256sum -c lom-<timestamp>.dump.age.sha256
age --decrypt -i lom-backup-key.txt -o lom.dump lom-<timestamp>.dump.age
pg_restore --list lom.dump | less        # inspect contents
```

**Inspect or extract data** into any scratch PostgreSQL 17 database:

```bash
createdb lom_restore
psql -d lom_restore -c 'drop schema public'   # the dump recreates it
pg_restore --no-owner --no-privileges --exit-on-error -d lom_restore lom.dump
```

**Disaster recovery into a new Supabase project** (Auth already owns the `auth` schema
there, so restore data only):

1. Create the project, then apply the schema: `supabase link` and `supabase db push`.
2. Restore data with triggers suspended for the session:
   ```bash
   PGOPTIONS='-c session_replication_role=replica' pg_restore --data-only --no-owner \
     --schema=public --schema=private -d "$NEW_DB_URL" lom.dump
   PGOPTIONS='-c session_replication_role=replica' pg_restore --data-only --no-owner \
     --table=users --table=identities -n auth -d "$NEW_DB_URL" lom.dump
   ```
3. Deploy the Edge Functions, set their secrets (`STAFF_ACCOUNTS_ALLOWED_ORIGINS` for Vercel origin), point Vercel at the new project
   (`VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`), verify `vercel.json` HTTP security headers, and sign in as the owner.

Do a **restore drill** into a scratch database after setup and then periodically; a
backup that has never been restored is not yet a backup. The scripted path was verified
locally against PostgreSQL (dump, verify, encrypt, checksum, decrypt, restore); the
disaster-recovery path into Supabase has not been exercised.

## Notes

- Artifacts are visible to repository collaborators but are encrypted to your key.
- GitHub disables scheduled workflows in repositories with no activity for 60 days;
  check the Actions tab if backups stop appearing.
- Once on a paid Supabase plan with managed backups/PITR, this workflow can be removed.
