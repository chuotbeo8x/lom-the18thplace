-- INSERT ... RETURNING checks SELECT visibility before the stable location
-- lookup can observe the new row. Owner/admin already have organization-wide
-- Location access; authorize them from the row's organization directly.
-- Staff keep the existing explicit-location predicate. No grants are changed.
alter policy locations_select on public.locations
using ((select private.is_org_admin(organization_id)) or (select private.can_access_location(id)));
