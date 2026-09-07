grant insert, update on public.people, public.tasks, public.task_checklist_items, public.assets, public.maintenance_issues, public.inventory_categories, public.inventory_items, public.stock_locations, public.location_inventory_settings to authenticated;

create policy people_insert on public.people for insert to authenticated
with check ((select private.is_org_admin(organization_id)));
create policy people_update on public.people for update to authenticated
using ((select private.is_org_admin(organization_id)))
with check ((select private.is_org_admin(organization_id)));

create policy tasks_insert on public.tasks for insert to authenticated
with check ((select private.has_location_role(location_id,array['owner','admin','location_manager','reception','housekeeping','maintenance','security','collaborator']::text[])));
create policy tasks_update on public.tasks for update to authenticated
using ((select private.has_location_role(location_id,array['owner','admin','location_manager','reception','housekeeping','maintenance','security','collaborator']::text[])))
with check ((select private.has_location_role(location_id,array['owner','admin','location_manager','reception','housekeeping','maintenance','security','collaborator']::text[])));

create policy task_checklist_insert on public.task_checklist_items for insert to authenticated
with check (exists(select 1 from public.tasks t where t.id=task_id and (select private.has_location_role(t.location_id,array['owner','admin','location_manager','reception','housekeeping','maintenance','security','collaborator']::text[]))));
create policy task_checklist_update on public.task_checklist_items for update to authenticated
using (exists(select 1 from public.tasks t where t.id=task_id and (select private.has_location_role(t.location_id,array['owner','admin','location_manager','reception','housekeeping','maintenance','security','collaborator']::text[]))))
with check (exists(select 1 from public.tasks t where t.id=task_id and (select private.has_location_role(t.location_id,array['owner','admin','location_manager','reception','housekeeping','maintenance','security','collaborator']::text[]))));

create policy assets_insert on public.assets for insert to authenticated
with check ((select private.has_location_role(location_id,array['owner','admin','location_manager','maintenance']::text[])));
create policy assets_update on public.assets for update to authenticated
using ((select private.has_location_role(location_id,array['owner','admin','location_manager','maintenance']::text[])))
with check ((select private.has_location_role(location_id,array['owner','admin','location_manager','maintenance']::text[])));

create policy maintenance_insert on public.maintenance_issues for insert to authenticated
with check ((select private.has_location_role(location_id,array['owner','admin','location_manager','reception','housekeeping','maintenance','security']::text[])));
create policy maintenance_update on public.maintenance_issues for update to authenticated
using ((select private.has_location_role(location_id,array['owner','admin','location_manager','reception','housekeeping','maintenance','security']::text[])))
with check ((select private.has_location_role(location_id,array['owner','admin','location_manager','reception','housekeeping','maintenance','security']::text[])));

create policy inventory_categories_insert on public.inventory_categories for insert to authenticated
with check ((select private.is_org_admin(organization_id)));
create policy inventory_categories_update on public.inventory_categories for update to authenticated
using ((select private.is_org_admin(organization_id)))
with check ((select private.is_org_admin(organization_id)));

create policy inventory_items_insert on public.inventory_items for insert to authenticated
with check ((select private.is_org_member(organization_id)) and exists(select 1 from public.organization_memberships m where m.organization_id=inventory_items.organization_id and m.user_id=(select auth.uid()) and m.status='active' and m.roles && array['owner','admin','location_manager']::text[]));
create policy inventory_items_update on public.inventory_items for update to authenticated
using ((select private.is_org_member(organization_id)) and exists(select 1 from public.organization_memberships m where m.organization_id=inventory_items.organization_id and m.user_id=(select auth.uid()) and m.status='active' and m.roles && array['owner','admin','location_manager']::text[]))
with check ((select private.is_org_member(organization_id)) and exists(select 1 from public.organization_memberships m where m.organization_id=inventory_items.organization_id and m.user_id=(select auth.uid()) and m.status='active' and m.roles && array['owner','admin','location_manager']::text[]));

create policy stock_locations_insert on public.stock_locations for insert to authenticated
with check ((select private.has_location_role(location_id,array['owner','admin','location_manager']::text[])));
create policy stock_locations_update on public.stock_locations for update to authenticated
using ((select private.has_location_role(location_id,array['owner','admin','location_manager']::text[])))
with check ((select private.has_location_role(location_id,array['owner','admin','location_manager']::text[])));

create policy location_inventory_settings_insert on public.location_inventory_settings for insert to authenticated
with check ((select private.has_location_role(location_id,array['owner','admin','location_manager']::text[])));
create policy location_inventory_settings_update on public.location_inventory_settings for update to authenticated
using ((select private.has_location_role(location_id,array['owner','admin','location_manager']::text[])))
with check ((select private.has_location_role(location_id,array['owner','admin','location_manager']::text[])));
