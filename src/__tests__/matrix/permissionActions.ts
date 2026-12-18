/**
 * The permission catalogue: every write a staff member can trigger from the app, paired with
 * the frontend predicate that decides whether the button shows. The matrix test runs each
 * write against the database as every role and compares the two answers.
 */
import type { Person, Task, MaintenanceIssue } from '../../types';
import {
  canAssignMaintenanceAtLocation,
  canAssignTaskAtLocation,
  canConfigureInventoryAtLocation,
  canCreateLocation,
  canCreateTaskAtLocation,
  canEditMaintenanceCost,
  canManageInventoryCatalog,
  canManagePeopleAccess,
  canManageSpaceDefinition,
  canManageStockLocationsAtLocation,
  canRecordBookingPayment,
  canRecordStockMovementType,
  canReportMaintenanceAtLocation,
  canSelfAssignMaintenanceAtLocation,
  canSetSpaceHousekeepingStatus,
  canSetSpaceOperationalStatus,
  canStartMaintenance,
  canTriageMaintenance,
  canUpdateLocationAtLocation,
  canWorkOnTask,
  hasCapabilityWithLocation,
} from '../../services/permissionService';
import { MatrixDb, id, q, sqlText } from './pgliteHarness';
import { MatrixFixture, ORG, OWNER_PERSON, OWNER_USER, PROFILE_TARGET_PERSON, RoleSubject, personFor } from './matrixFixture';

export type Scope = 'assigned' | 'unassigned' | 'organization';

export interface ActionContext {
  m: MatrixDb;
  f: MatrixFixture;
  subject: RoleSubject;
  loc: number;
  /** Values the setup step created as the owner, for the attempt to use. */
  setup: Record<string, string>;
}

export interface PermissionAction {
  key: string;
  /** Organization-level actions run once; location actions run in an assigned and an unassigned Location. */
  level: 'location' | 'organization';
  ui: (person: Person, ctx: ActionContext) => boolean;
  setup?: (ctx: ActionContext) => Promise<Record<string, string>>;
  sql: (ctx: ActionContext) => string;
}

const L = (ctx: ActionContext) => ctx.f.at[ctx.loc];
const loc = (ctx: ActionContext) => L(ctx).location;
const me = (ctx: ActionContext) => id(ctx.subject.person);

const one = async (m: MatrixDb, sql: string) => (await m.rows<{ v: string }>(sql))[0].v;

const taskFor = (ctx: ActionContext, assignedTo?: string): Task =>
  ({ id: 'matrix', locationId: loc(ctx), assignedTo, status: 'todo' }) as unknown as Task;

const issueFor = (ctx: ActionContext, status: MaintenanceIssue['status'], assignedTo?: string): MaintenanceIssue =>
  ({ id: 'matrix', locationId: loc(ctx), status, assignedTo }) as unknown as MaintenanceIssue;

/** Owner creates a Task assigned to the subject. Returns nothing if the subject cannot hold Tasks. */
async function ownTask(ctx: ActionContext): Promise<Record<string, string>> {
  const task = await one(ctx.m, `select public.create_task_with_checklist(${q(ctx.loc)},
    p_title=>'Own task', p_assigned_to_person_id=>'${me(ctx)}',
    p_checklist=>'[{"text":"Step one"}]'::jsonb) v`);
  const item = await one(ctx.m, `select id::text v from public.task_checklist_items where task_id='${task}' limit 1`);
  return { task, item };
}

async function ownAssignedIssue(ctx: ActionContext): Promise<Record<string, string>> {
  await ctx.m.exec(`select public.assign_maintenance_issue('${L(ctx).issue}','${me(ctx)}')`);
  return {};
}

export const PERMISSION_ACTIONS: PermissionAction[] = [
  // Locations
  {
    key: 'create Location',
    level: 'organization',
    ui: (p) => canCreateLocation(p),
    sql: () => `insert into public.locations(organization_id,name,code) values (${q(ORG)},'New','new-loc') returning id`,
  },
  {
    key: 'edit Location details',
    level: 'location',
    ui: (p, c) => canUpdateLocationAtLocation(p, loc(c)),
    setup: async (c) => {
      const [row] = await c.m.rows<any>(`select name,code,type,timezone,status from public.locations where id='${loc(c)}'`);
      return row;
    },
    sql: (c) => `select public.update_location_operational('${loc(c)}',${sqlText(c.setup.name + ' edited')},${sqlText(c.setup.code)},${sqlText(c.setup.type)},
      p_timezone=>${sqlText(c.setup.timezone)}, p_status=>${sqlText(c.setup.status)})`,
  },
  {
    key: 'edit Location booking settings',
    level: 'location',
    ui: (p, c) => canUpdateLocationAtLocation(p, loc(c)),
    sql: (c) => `select public.update_location_booking_settings('${loc(c)}',false,array[6,7]::smallint[])`,
  },
  // Spaces and pricing
  {
    key: 'create Space',
    level: 'location',
    ui: (p, c) => canManageSpaceDefinition(p, loc(c)),
    sql: (c) => `select public.create_space('${loc(c)}','New room','new-room-${c.loc}','bedroom')`,
  },
  {
    key: 'edit Space definition',
    level: 'location',
    ui: (p, c) => canManageSpaceDefinition(p, loc(c)),
    sql: (c) => `select public.update_space_definition('${L(c).spareSpace}','Spare renamed','spare-${c.loc}','bedroom')`,
  },
  {
    key: 'edit Space pricing',
    level: 'location',
    ui: (p, c) => canManageSpaceDefinition(p, loc(c)),
    sql: (c) => `select public.update_space_pricing('${L(c).spareSpace}',false,500000)`,
  },
  {
    key: 'set Space operational status',
    level: 'location',
    ui: (p, c) => canSetSpaceOperationalStatus(p, loc(c)),
    sql: (c) => `select public.set_space_operational_status('${L(c).spareSpace}','unavailable')`,
  },
  {
    key: 'set Space housekeeping status',
    level: 'location',
    ui: (p, c) => canSetSpaceHousekeepingStatus(p, loc(c)),
    sql: (c) => `select public.set_space_housekeeping_status('${L(c).spareSpace}','dirty')`,
  },
  {
    key: 'create rate rule',
    level: 'location',
    ui: (p, c) => canManageSpaceDefinition(p, loc(c)),
    sql: (c) => `select public.upsert_space_rate_rule(null,'${loc(c)}',null,'Holiday','holiday','2030-04-30','2030-05-01',null,'percent',20)`,
  },
  {
    key: 'create voucher',
    level: 'location',
    ui: (p, c) => canManageSpaceDefinition(p, loc(c)),
    sql: (c) => `select public.upsert_booking_voucher(null,'${loc(c)}',null,'MATRIX${c.loc}','Matrix','percent',10)`,
  },
  // Bookings and money
  {
    key: 'create Booking',
    level: 'location',
    ui: (p, c) => hasCapabilityWithLocation(p, 'manageBookings', loc(c)),
    sql: (c) => `select public.create_booking_with_spaces('${loc(c)}',array['${L(c).spareSpace}'::uuid],'Matrix guest','2030-03-01T14:00:00Z','2030-03-02T05:00:00Z')`,
  },
  {
    key: 'edit Booking',
    level: 'location',
    ui: (p, c) => hasCapabilityWithLocation(p, 'manageBookings', loc(c)),
    sql: (c) => `select public.update_booking_with_spaces('${L(c).booking}',array['${L(c).space}'::uuid],'Guest renamed',
      '2030-01-10T14:00:00Z','2030-01-12T05:00:00Z','overnight',1)`,
  },
  {
    key: 'confirm Booking',
    level: 'location',
    ui: (p, c) => hasCapabilityWithLocation(p, 'manageBookings', loc(c)),
    sql: (c) => `select public.set_booking_status('${L(c).booking}','confirmed')`,
  },
  {
    key: 'record deposit',
    level: 'location',
    ui: (p, c) => canRecordBookingPayment(p, loc(c), 'deposit', 'pending'),
    sql: (c) => `select public.record_booking_payment('${L(c).booking}','deposit',100000,'cash')`,
  },
  {
    key: 'record refund',
    level: 'location',
    ui: (p, c) => canRecordBookingPayment(p, loc(c), 'refund', 'pending'),
    setup: async (c) => {
      await c.m.exec(`select public.record_booking_payment('${L(c).booking}','payment',200000,'cash')`);
      return {};
    },
    sql: (c) => `select public.record_booking_payment('${L(c).booking}','refund',50000,'cash')`,
  },
  // Tasks
  {
    // Mirrors TasksView: a manager picks any type; anyone else creates a guest-service Task for themselves.
    key: 'create Task',
    level: 'location',
    ui: (p, c) => canCreateTaskAtLocation(p, loc(c)),
    sql: (c) => canAssignTaskAtLocation(personFor(c.subject), loc(c))
      ? `select public.create_task_with_checklist('${loc(c)}',p_title=>'Matrix task',p_type=>'housekeeping')`
      : `select public.create_task_with_checklist('${loc(c)}',p_title=>'Matrix task',p_type=>'guest_service',
          p_assigned_to_person_id=>'${me(c)}')`,
  },
  {
    key: 'assign Task to someone',
    level: 'location',
    ui: (p, c) => canAssignTaskAtLocation(p, loc(c)),
    sql: (c) => `select public.update_task_core('${L(c).task}',p_title=>'Manual task ${c.loc}',p_assigned_to_person_id=>${q(OWNER_PERSON)})`,
  },
  {
    key: 'complete unassigned Task',
    level: 'location',
    ui: (p, c) => canWorkOnTask(p, taskFor(c)),
    sql: (c) => `select public.complete_task_with_operations('${L(c).task}')`,
  },
  {
    key: 'start own Task',
    level: 'location',
    ui: (p, c) => canWorkOnTask(p, taskFor(c, me(c))),
    setup: ownTask,
    sql: (c) => `select public.update_task_core('${c.setup.task}',p_title=>'Own task',
      p_assigned_to_person_id=>'${me(c)}',p_status=>'in_progress')`,
  },
  {
    key: 'tick own checklist item',
    level: 'location',
    ui: (p, c) => canWorkOnTask(p, taskFor(c, me(c))),
    setup: ownTask,
    sql: (c) => `select public.set_task_checklist_item_completed('${c.setup.item}',true)`,
  },
  {
    key: 'complete own Task',
    level: 'location',
    ui: (p, c) => canWorkOnTask(p, taskFor(c, me(c))),
    setup: ownTask,
    sql: (c) => `select public.complete_task_with_operations('${c.setup.task}')`,
  },
  // Maintenance
  {
    key: 'report Maintenance issue',
    level: 'location',
    ui: (p, c) => canReportMaintenanceAtLocation(p, loc(c)),
    sql: (c) => `select public.create_maintenance_issue('${loc(c)}',null,null,'Matrix',null,'normal','Broken lamp')`,
  },
  {
    key: 'assign issue to someone',
    level: 'location',
    ui: (p, c) => canAssignMaintenanceAtLocation(p, loc(c)),
    sql: (c) => `select public.assign_maintenance_issue('${L(c).issue}',${q(OWNER_PERSON)})`,
  },
  {
    // Mirrors MaintenanceView and OperationalTodayView: a technician who reports an issue takes it on.
    key: 'report issue assigned to self',
    level: 'location',
    ui: (p, c) => canReportMaintenanceAtLocation(p, loc(c))
      && (canAssignMaintenanceAtLocation(p, loc(c)) || canSelfAssignMaintenanceAtLocation(p, loc(c))),
    sql: (c) => `select public.create_maintenance_issue('${loc(c)}',null,null,'Matrix','${me(c)}','normal','Broken fan')`,
  },
  {
    // No screen lets a non-manager pick up an issue someone else reported; the database agrees.
    key: 'pick up existing issue',
    level: 'location',
    ui: (p, c) => canAssignMaintenanceAtLocation(p, loc(c)),
    sql: (c) => `select public.assign_maintenance_issue('${L(c).issue}','${me(c)}')`,
  },
  {
    key: 'triage issue',
    level: 'location',
    ui: (p, c) => canTriageMaintenance(p, issueFor(c, 'reported')),
    sql: (c) => `select public.set_maintenance_issue_status('${L(c).issue}','triaged')`,
  },
  {
    key: 'start own assigned issue',
    level: 'location',
    ui: (p, c) => canStartMaintenance(p, issueFor(c, 'assigned', me(c))),
    setup: ownAssignedIssue,
    sql: (c) => `select public.set_maintenance_issue_status('${L(c).issue}','in_progress')`,
  },
  {
    key: 'set issue cost',
    level: 'location',
    ui: (p, c) => canEditMaintenanceCost(p, loc(c), false),
    sql: (c) => `select public.set_maintenance_issue_cost('${L(c).issue}',150000)`,
  },
  // Assets
  {
    key: 'create Asset',
    level: 'location',
    ui: (p, c) => hasCapabilityWithLocation(p, 'manageAssets', loc(c)),
    sql: (c) => `insert into public.assets(location_id,code,name,category) values ('${loc(c)}','new-${c.loc}','Fan','hvac') returning id`,
  },
  {
    key: 'edit Asset',
    level: 'location',
    ui: (p, c) => hasCapabilityWithLocation(p, 'manageAssets', loc(c)),
    sql: (c) => `update public.assets set notes='Checked' where id='${L(c).asset}' and location_id='${loc(c)}' returning id`,
  },
  {
    key: 'log activity after Asset edit',
    level: 'location',
    ui: (p, c) => hasCapabilityWithLocation(p, 'manageAssets', loc(c)),
    sql: (c) => `select public.log_activity(${q(ORG)},'${loc(c)}','asset','${L(c).asset}','ASSET_UPDATED','Matrix')`,
  },
  // Inventory
  {
    key: 'create inventory item',
    level: 'organization',
    ui: (p) => canManageInventoryCatalog(p),
    sql: (c) => `insert into public.inventory_items(organization_id,category_id,name,code,base_unit)
      select ${q(ORG)},category_id,'Soap','soap','pcs' from public.inventory_items where id='${c.f.item}' returning id`,
  },
  {
    key: 'create stock location',
    level: 'location',
    ui: (p, c) => canManageStockLocationsAtLocation(p, loc(c)),
    sql: (c) => `insert into public.stock_locations(location_id,name,code) values ('${loc(c)}','Shelf','shelf-${c.loc}') returning id`,
  },
  {
    key: 'set Location minimum stock',
    level: 'location',
    ui: (p, c) => canConfigureInventoryAtLocation(p, loc(c)),
    sql: (c) => `insert into public.location_inventory_settings(location_id,inventory_item_id,minimum_stock,active)
      values ('${loc(c)}','${c.f.item}',5,true) returning location_id`,
  },
  {
    key: 'record stock consumption',
    level: 'location',
    ui: (p, c) => canRecordStockMovementType(p, loc(c), 'consumption'),
    sql: (c) => `select public.record_stock_movement('${loc(c)}','${c.f.item}','consumption',1,'pcs','${L(c).stockLocation}')`,
  },
  {
    key: 'record stock in',
    level: 'location',
    ui: (p, c) => canRecordStockMovementType(p, loc(c), 'stock_in'),
    sql: (c) => `select public.record_stock_movement('${loc(c)}','${c.f.item}','stock_in',1,'pcs',null,'${L(c).stockLocation}')`,
  },
  // People
  {
    key: 'edit staff profile and roles',
    level: 'organization',
    ui: (p) => canManagePeopleAccess(p),
    sql: () => `select public.save_person_profile(${q(ORG)},${q(PROFILE_TARGET_PERSON)},'Profile Target','target@matrix.test',
      null,null,'active',null,array['reception'],array[${q(21)}]::uuid[])`,
  },
];

export { OWNER_USER };
