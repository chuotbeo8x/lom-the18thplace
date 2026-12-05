import { StaffError, type StaffInput } from './handler.ts';

const allowed = new Set([
  'staff_not_authorized',
  'staff_person_not_found',
  'staff_ambiguous_membership',
  'staff_owner_required',
  'staff_no_account',
  'staff_shared_account',
  'staff_self_reset',
  'staff_self_deactivate',
  'staff_last_owner',
  'staff_invalid_roles',
  'staff_invalid_email',
  'staff_invalid_locations',
  'staff_locations_required',
  'staff_email_other_person',
  'staff_invitation_other_person',
  'staff_already_active',
  'staff_email_mismatch',
  'staff_email_exists',
  'staff_invalid_avatar_url',
]);

export async function executeStaff(
  sql: any,
  auth: any,
  actor: string,
  input: StaffInput
): Promise<{ personId: string }> {
  let createdId: string | null = null;
  let personId: string = input.personId!;
  try {
    await sql.begin(async (tx: any) => {
      await tx`select set_config('request.jwt.claim.sub',${actor},true)`;
      await tx`set local lock_timeout = '5s'`;
      await tx`set local statement_timeout = '15s'`;
      // Keep membership locks alive through the bounded Auth HTTP operation.
      await tx`set local idle_in_transaction_session_timeout = '30s'`;

      if (input.action === 'deactivate') {
        const [{ result }] = await tx`select private.deactivate_staff_account(${input.organizationId}::uuid,${input.personId}::uuid) as result`;
        personId = result.person_id;
        if (result.user_id && !result.shared_account) {
          const { error } = await auth.auth.admin.updateUserById(result.user_id, {
            ban_duration: '876000h',
          });
          if (error) throw new StaffError('staff_auth_update_failed', 503);
          await tx`delete from auth.sessions where user_id = ${result.user_id}::uuid`;
        }
        return;
      }

      const [{ context }] = await tx`select private.prepare_staff_account(${input.organizationId}::uuid,${input.personId}::uuid,${input.email},${input.roles}::text[],${input.locationIds}::uuid[],${input.action === 'reset'}) as context`;
      let userId = context.user_id;
      if (input.action === 'reset' || userId) {
        // Audit first, inside the transaction: an Auth refusal rolls back the audit log.
        if (input.action === 'reset') {
          await tx`select private.append_activity(${input.organizationId}::uuid,null,'person',${input.personId}::uuid,'STAFF_PASSWORD_RESET','Reset staff login password')`;
        }
        // Call GoTrue BEFORE deleting auth.sessions in tx: GoTrue updates auth.users and
        // revokes sessions on its own DB connection, so holding an uncommitted DELETE lock
        // on auth.sessions across the HTTP call would self-deadlock on active logins.
        const { error } = await auth.auth.admin.updateUserById(userId, {
          password: input.password,
          ban_duration: 'none',
          app_metadata: { must_change_password: true },
        });
        if (error) {
          if (error.code === 'weak_password') throw new StaffError('staff_weak_password');
          throw new StaffError('staff_auth_update_failed');
        }
        // Defense-in-depth: ensure no residual sessions remain for this identity.
        await tx`delete from auth.sessions where user_id = ${userId}::uuid`;
      } else {
        // Disabled until application commit succeeds: an interrupted provision
        // cannot grant a usable account without a completed membership.
        const { data, error } = await auth.auth.admin.createUser({
          email: input.email,
          password: input.password,
          email_confirm: true,
          ban_duration: '876000h',
          app_metadata: { must_change_password: true },
        });
        if (error) {
          if (error.code === 'email_exists') throw new StaffError('staff_email_exists');
          if (error.code === 'weak_password') throw new StaffError('staff_weak_password');
          throw new StaffError('staff_auth_create_failed');
        }
        userId = data.user.id;
        createdId = userId;
      }
      if (input.action === 'provision') {
        const [row] = await tx`select private.finish_staff_account(${input.organizationId}::uuid,${input.personId}::uuid,${userId}::uuid,${input.email},${input.roles}::text[],${input.locationIds}::uuid[],${tx.json(input.profile)}::jsonb) as person_id`;
        personId = row.person_id;
      }
    });
    if (createdId) {
      const { error } = await auth.auth.admin.updateUserById(createdId, { ban_duration: 'none' });
      if (error) throw new StaffError('staff_provision_incomplete', 503);
    }
    return { personId };
  } catch (e: any) {
    // Do not delete on an ambiguous COMMIT: that could destroy a committed
    // membership. A created identity stays banned and requires reconciliation.
    if (createdId) throw new StaffError('staff_provision_incomplete', 503);
    if (e instanceof StaffError) throw e;
    if (allowed.has(e?.message)) {
      throw new StaffError(e.message, e.message === 'staff_not_authorized' ? 403 : 400);
    }
    throw new StaffError('staff_operation_failed', 503);
  }
}

/**
 * The signed-in user replaces their own password. app_metadata is writable only with
 * the service role, so the forced-change flag can be cleared only by actually changing
 * the password here; the client cannot clear it on its own.
 */
export async function changeOwnPassword(
  auth: any,
  actor: string,
  password: string,
  isCurrentPassword: (actor: string, password: string) => Promise<boolean>,
  options?: { currentPassword?: string; revokeSessions?: (actor: string) => Promise<void> }
): Promise<void> {
  if (options?.currentPassword !== undefined) {
    let validCurrent: boolean;
    try {
      validCurrent = await isCurrentPassword(actor, options.currentPassword);
    } catch {
      throw new StaffError('staff_operation_failed', 503);
    }
    if (!validCurrent) throw new StaffError('staff_invalid_current_password', 400);
  }
  let same: boolean;
  try {
    same = await isCurrentPassword(actor, password);
  } catch {
    throw new StaffError('staff_operation_failed', 503);
  }
  // Re-entering the temporary (manager-known) password must not clear the flag.
  if (same) throw new StaffError('staff_same_password');
  const { error } = await auth.auth.admin.updateUserById(actor, {
    password,
    app_metadata: { must_change_password: false },
  });
  if (error) {
    if (error.code === 'weak_password') throw new StaffError('staff_weak_password');
    throw new StaffError('staff_auth_update_failed', 503);
  }
  if (options?.revokeSessions) {
    await options.revokeSessions(actor).catch(() => {});
  }
}

/** Per-caller allowance shared by all function instances (see private.consume_rate_limit). */
export const STAFF_RATE_LIMIT = { requests: 10, windowSeconds: 60 };

export async function consumeStaffRateLimit(sql: any, actor: string): Promise<boolean> {
  try {
    const [row] = await sql`select private.consume_rate_limit(${actor}::uuid,'staff-accounts',${STAFF_RATE_LIMIT.requests},${STAFF_RATE_LIMIT.windowSeconds}) as allowed`;
    return row?.allowed === true;
  } catch {
    throw new StaffError('staff_operation_failed', 503);
  }
}
