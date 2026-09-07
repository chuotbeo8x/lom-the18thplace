create or replace function private.append_activity(
  p_organization_id uuid,
  p_location_id uuid,
  p_entity_type text,
  p_entity_id uuid,
  p_action text,
  p_description text default null,
  p_previous_data jsonb default null,
  p_new_data jsonb default null
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := gen_random_uuid();
  v_person_id uuid;
  v_actor_name text;
  v_location_org_id uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'authentication required';
  end if;

  if p_location_id is not null then
    select organization_id into v_location_org_id from public.locations where id = p_location_id;
    if v_location_org_id is null or v_location_org_id <> p_organization_id then
      raise exception 'location does not belong to organization';
    end if;
    if not private.can_access_location(p_location_id) then
      raise exception 'not authorized';
    end if;
  elsif not private.is_org_member(p_organization_id) then
    raise exception 'not authorized';
  end if;

  select m.person_id, p.name
    into v_person_id, v_actor_name
  from public.organization_memberships m
  left join public.people p on p.id = m.person_id
  where m.organization_id = p_organization_id
    and m.user_id = (select auth.uid())
    and m.status = 'active'
  limit 1;

  insert into public.activity_logs(
    id, organization_id, location_id, actor_user_id, actor_person_id, actor_name,
    entity_type, entity_id, action, description, previous_data, new_data
  ) values (
    v_id, p_organization_id, p_location_id, (select auth.uid()), v_person_id, v_actor_name,
    p_entity_type, p_entity_id, p_action, p_description, p_previous_data, p_new_data
  );

  return v_id;
end;
$$;

create or replace function public.log_activity(
  p_organization_id uuid,
  p_location_id uuid,
  p_entity_type text,
  p_entity_id uuid,
  p_action text,
  p_description text default null,
  p_previous_data jsonb default null,
  p_new_data jsonb default null
) returns uuid
language sql
security invoker
set search_path = ''
as $$
  select private.append_activity(
    p_organization_id, p_location_id, p_entity_type, p_entity_id,
    p_action, p_description, p_previous_data, p_new_data
  );
$$;

revoke insert on public.activity_logs from authenticated;
drop policy if exists activity_rpc_insert on public.activity_logs;

revoke all on function private.append_activity(uuid,uuid,text,uuid,text,text,jsonb,jsonb) from public, anon;
grant execute on function private.append_activity(uuid,uuid,text,uuid,text,text,jsonb,jsonb) to authenticated;
revoke all on function public.log_activity(uuid,uuid,text,uuid,text,text,jsonb,jsonb) from public, anon;
grant execute on function public.log_activity(uuid,uuid,text,uuid,text,text,jsonb,jsonb) to authenticated;
