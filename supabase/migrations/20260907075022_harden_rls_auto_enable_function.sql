-- Hosted projects may install this platform event helper; local/fresh projects
-- need not have it. Keep the original revocation whenever the helper exists.
do $$ begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke all on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end $$;
