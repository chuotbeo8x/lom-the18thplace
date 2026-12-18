/**
 * One organization, two Locations (A assigned to every staff user, B not assigned),
 * one staff user per role combination, plus an inactive member and an owner of another
 * organization. Every operational object exists once in A and once in B.
 */
import type { Person, PersonRole } from '../../types';
import { MatrixDb, id, q } from './pgliteHarness';

export const ORG = 201;
export const OTHER_ORG = 202;
export const LOC_A = 21;
export const LOC_B = 22;
export const OTHER_ORG_LOC = 23;
export const OWNER_USER = 1;
export const OWNER_PERSON = 61;
export const PROFILE_TARGET_PERSON = 90;

export interface RoleSubject {
  key: string;
  roles: PersonRole[];
  user: number;
  person: number;
  /** Membership active and in this organization. */
  active: boolean;
  /** Belongs to a different organization entirely. */
  foreign?: boolean;
}

export const ROLE_COMBINATIONS: PersonRole[][] = [
  ['owner'],
  ['admin'],
  ['location_manager'],
  ['reception'],
  ['housekeeping'],
  ['maintenance'],
  ['security'],
  ['accountant'],
  ['collaborator'],
  ['reception', 'housekeeping'],
  ['maintenance', 'accountant'],
  ['location_manager', 'accountant'],
];

export const SUBJECTS: RoleSubject[] = [
  ...ROLE_COMBINATIONS.map((roles, index) => ({
    key: roles.join('+'),
    roles,
    user: 300 + index,
    person: 400 + index,
    active: true,
  })),
  { key: 'inactive reception', roles: ['reception'], user: 390, person: 490, active: false },
  { key: 'owner of another org', roles: ['owner'], user: 391, person: 491, active: true, foreign: true },
];

export interface LocationObjects {
  location: string;
  space: string;
  spareSpace: string;
  booking: string;
  task: string;
  issue: string;
  stockLocation: string;
  asset: string;
}

export interface MatrixFixture {
  item: string;
  unit: string;
  at: Record<number, LocationObjects>;
}

export function personFor(subject: RoleSubject): Person {
  return {
    id: id(subject.person),
    organizationId: id(subject.foreign ? OTHER_ORG : ORG),
    name: subject.key,
    phone: '',
    email: `${subject.user}@matrix.test`,
    status: subject.active ? 'active' : 'inactive',
    assignedLocationIds: subject.foreign ? [id(OTHER_ORG_LOC)] : [id(LOC_A)],
    roles: subject.roles,
    createdAt: '2030-01-01T00:00:00Z',
    updatedAt: '2030-01-01T00:00:00Z',
  } as Person;
}

const scalar = async (m: MatrixDb, sql: string) => {
  const [row] = await m.rows<{ v: string }>(sql);
  return row.v;
};

export async function seedMatrixFixture(m: MatrixDb): Promise<MatrixFixture> {
  const staff = SUBJECTS.filter((s) => !s.foreign);
  const foreign = SUBJECTS.filter((s) => s.foreign);
  const roleArray = (roles: PersonRole[]) => `array[${roles.map((r) => `'${r}'`).join(',')}]`;

  await m.asSuperuser();
  await m.exec(`
    insert into auth.users values (${q(OWNER_USER)},'owner@matrix.test'), (${q(89)},'target@matrix.test');
    insert into auth.users select u, 'u' || u::text || '@matrix.test' from unnest(array[${SUBJECTS.map((s) => q(s.user)).join(',')}]::uuid[]) u;
    insert into public.organizations(id,name,code) values (${q(ORG)},'Matrix Org','matrix'), (${q(OTHER_ORG)},'Other Org','other');
    insert into public.locations(id,organization_id,name,code) values
      (${q(LOC_A)},${q(ORG)},'Location A','loc-a'),
      (${q(LOC_B)},${q(ORG)},'Location B','loc-b'),
      (${q(OTHER_ORG_LOC)},${q(OTHER_ORG)},'Other Location','other-loc');
    insert into public.people(id,organization_id,name,email) values
      (${q(OWNER_PERSON)},${q(ORG)},'Owner','owner@matrix.test'),
      (${q(PROFILE_TARGET_PERSON)},${q(ORG)},'Profile Target','target@matrix.test');
    insert into public.organization_memberships(id,organization_id,user_id,person_id,roles,status) values
      (${q(101)},${q(ORG)},${q(OWNER_USER)},${q(OWNER_PERSON)},array['owner'],'active'),
      (${q(190)},${q(ORG)},${q(89)},${q(PROFILE_TARGET_PERSON)},array['reception'],'active');
    insert into public.membership_locations(membership_id,location_id) values (${q(190)},${q(LOC_A)});
  `);
  for (const s of staff) {
    await m.exec(`
      insert into public.people(id,organization_id,name,email,status) values
        (${q(s.person)},${q(ORG)},'${s.key}','u${id(s.user)}@matrix.test','${s.active ? 'active' : 'inactive'}');
      insert into public.organization_memberships(id,organization_id,user_id,person_id,roles,status) values
        (${q(s.person + 100)},${q(ORG)},${q(s.user)},${q(s.person)},${roleArray(s.roles)},'${s.active ? 'active' : 'inactive'}');
      insert into public.membership_locations(membership_id,location_id) values (${q(s.person + 100)},${q(LOC_A)});
    `);
  }
  for (const s of foreign) {
    await m.exec(`
      insert into public.people(id,organization_id,name,email) values (${q(s.person)},${q(OTHER_ORG)},'${s.key}','u${id(s.user)}@matrix.test');
      insert into public.organization_memberships(id,organization_id,user_id,person_id,roles,status) values
        (${q(s.person + 100)},${q(OTHER_ORG)},${q(s.user)},${q(s.person)},${roleArray(s.roles)},'active');
      insert into public.membership_locations(membership_id,location_id) values (${q(s.person + 100)},${q(OTHER_ORG_LOC)});
    `);
  }

  const category = await scalar(m, `insert into public.inventory_categories(organization_id,name) values (${q(ORG)},'Linen') returning id v`);
  const item = await scalar(m, `insert into public.inventory_items(organization_id,category_id,name,code,base_unit) values (${q(ORG)},'${category}','Towel','towel','pcs') returning id v`);

  const at: Record<number, LocationObjects> = {};
  for (const [loc, spaceNo] of [[LOC_A, 31], [LOC_B, 32]] as const) {
    await m.asSuperuser();
    await m.exec(`insert into public.spaces(id,location_id,name,code,type) values
      (${q(spaceNo)},${q(loc)},'Room ${loc}','room-${loc}','bedroom'),
      (${q(spaceNo + 10)},${q(loc)},'Spare ${loc}','spare-${loc}','bedroom')`);
    const stockLocation = await scalar(m, `insert into public.stock_locations(location_id,name,code) values (${q(loc)},'Store ${loc}','store-${loc}') returning id v`);
    const asset = await scalar(m, `insert into public.assets(location_id,code,name,category) values (${q(loc)},'ac-${loc}','Air con ${loc}','hvac') returning id v`);

    await m.asUser(OWNER_USER);
    const booking = await scalar(m, `select public.create_booking_with_spaces(${q(loc)},array[${q(spaceNo)}::uuid],'Guest ${loc}','2030-01-10T14:00:00Z','2030-01-12T05:00:00Z') v`);
    const task = await scalar(m, `select public.create_task_with_checklist(${q(loc)},p_title=>'Manual task ${loc}') v`);
    const issue = await scalar(m, `select public.create_maintenance_issue(${q(loc)},null,null,'Owner',null,'normal','Leak ${loc}') v`);
    await m.exec(`select public.record_stock_movement(${q(loc)},'${item}','stock_in',100,'pcs',null,'${stockLocation}')`);

    at[loc] = {
      location: id(loc),
      space: id(spaceNo),
      spareSpace: id(spaceNo + 10),
      booking,
      task,
      issue,
      stockLocation,
      asset,
    };
  }
  await m.asSuperuser();
  return { item, unit: 'pcs', at };
}
