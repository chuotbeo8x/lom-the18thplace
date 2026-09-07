alter function public.create_booking_with_spaces(uuid,uuid[],text,timestamptz,timestamptz,text,integer,text,text,text,text,text,numeric,numeric,numeric,numeric,numeric,text,numeric) security invoker;
alter function public.set_booking_status(uuid,text) security invoker;
alter function public.record_stock_movement(uuid,uuid,text,numeric,text,uuid,uuid,text,text,uuid,uuid,uuid,uuid) security invoker;

grant insert on public.bookings, public.space_reservations, public.activity_logs, public.stock_movements to authenticated;
grant update on public.bookings, public.space_reservations, public.stock_balances to authenticated;
grant insert on public.stock_balances to authenticated;

create policy bookings_rpc_insert on public.bookings for insert to authenticated with check ((select private.can_access_location(location_id)));
create policy bookings_rpc_update on public.bookings for update to authenticated using ((select private.can_access_location(location_id))) with check ((select private.can_access_location(location_id)));
create policy reservations_rpc_insert on public.space_reservations for insert to authenticated with check ((select private.can_access_location(location_id)));
create policy reservations_rpc_update on public.space_reservations for update to authenticated using ((select private.can_access_location(location_id))) with check ((select private.can_access_location(location_id)));
create policy balances_rpc_insert on public.stock_balances for insert to authenticated with check (exists(select 1 from public.stock_locations sl where sl.id=stock_balances.stock_location_id and (select private.can_access_location(sl.location_id))));
create policy balances_rpc_update on public.stock_balances for update to authenticated using (exists(select 1 from public.stock_locations sl where sl.id=stock_balances.stock_location_id and (select private.can_access_location(sl.location_id)))) with check (exists(select 1 from public.stock_locations sl where sl.id=stock_balances.stock_location_id and (select private.can_access_location(sl.location_id))));
create policy movements_rpc_insert on public.stock_movements for insert to authenticated with check ((select private.can_access_location(location_id)));
create policy activity_rpc_insert on public.activity_logs for insert to authenticated with check ((location_id is not null and (select private.can_access_location(location_id))) or (location_id is null and (select private.is_org_member(organization_id))));
