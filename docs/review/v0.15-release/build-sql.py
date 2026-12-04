"""Build reviewable SQL Editor scripts from the three canonical migrations."""
from pathlib import Path
import re

folder = Path(__file__).resolve().parent
repo = folder.parents[2]
sources = [
    "20261203000300_financial_engine.sql",
    "20261203000400_financial_read_models.sql",
    "20261203000500_financial_workspace.sql",
]
preflight = (folder / "01-hosted-preflight.sql").read_text().split("with expected_tables", 1)[1]
preflight = "with expected_tables" + preflight.split("\nselect check_name,", 1)[0]
verify = (folder / "verify.sql").read_text().split("with expected_tables", 1)[1]
verify = "with expected_tables" + verify.split("\nselect check_name,", 1)[0]


def guard(checks):
    return f"""do $release_check$
declare failed text;
begin
{checks}
select string_agg(check_name, ', ' order by check_name) into failed
from checks where ok is distinct from true;
if failed is not null then
  raise exception 'V0.15 stopped: %', failed;
end if;
end;
$release_check$;
"""


batch = """-- Kural Business V0.15. Confirm project zvwiiydzkfppjoljabby in the dashboard first.
-- Run the entire script as one selection. Stop on any error.
begin isolation level repeatable read;
set local lock_timeout = '5s';
set local statement_timeout = '2min';
lock table supabase_migrations.schema_migrations in share row exclusive mode;
""" + guard(preflight)
for filename in sources:
    version, name = filename.removesuffix(".sql").split("_", 1)
    source = (repo / "supabase" / "migrations" / filename).read_text()
    body = re.fullmatch(r"begin;\s*(.*?)\s*commit;\s*", source, re.S).group(1)
    marker = f"$kural_{version}$"
    assert marker not in body, filename
    batch += f"""
-- {filename}
{body}

insert into supabase_migrations.schema_migrations(version,name,statements)
values ('{version}','{name}',array[{marker}
{body}
{marker}]::text[]);
"""
batch += "\n" + guard(verify)
(folder / "02-hosted-rehearsal.sql").write_text(batch + "\nrollback;\n")
(folder / "03-hosted-deploy.sql").write_text(batch + "\ncommit;\n")
(folder / "04-hosted-verify.sql").write_text("""begin read only;
""" + (folder / "verify.sql").read_text() + """
select format('accounts=%s shops=%s members=%s customers=%s suppliers=%s items=%s',
  (select count(*) from auth.users),(select count(*) from public.businesses),
  (select count(*) from public.business_members),(select count(*) from public.parties where kind='customer'),
  (select count(*) from public.parties where kind='supplier'),(select count(*) from public.items)) as existing_data_counts;
commit;
""")
