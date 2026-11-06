import { StaffError, type StaffInput } from './handler.ts';
const allowed = new Set(['staff_not_authorized','staff_person_not_found','staff_ambiguous_membership','staff_owner_required','staff_no_account','staff_shared_account','staff_self_reset','staff_invalid_roles','staff_invalid_email','staff_invalid_locations','staff_locations_required','staff_email_other_person','staff_invitation_other_person','staff_already_active','staff_email_mismatch','staff_email_exists']);
export async function executeStaff(sql:any,auth:any,actor:string,input:StaffInput):Promise<{personId:string}>{
    let createdId: string | null=null;
    let personId: string=input.personId!;
    try {
      await sql.begin(async (tx:any)=>{
        await tx`select set_config('request.jwt.claim.sub',${actor},true)`;
        await tx`set local lock_timeout = '5s'`;
        await tx`set local statement_timeout = '15s'`;
        // Keep membership locks alive through the bounded Auth HTTP operation.
        await tx`set local idle_in_transaction_session_timeout = '30s'`;
        const [{context}]=await tx`select private.prepare_staff_account(${input.organizationId}::uuid,${input.personId}::uuid,${input.email},${input.roles}::text[],${input.locationIds}::uuid[],${input.action==='reset'}) as context`;
        let userId=context.user_id;
        if (input.action==='reset' || userId) {
          // Audit first, inside the transaction: if anything below fails the whole
          // reset rolls back, so a password can no longer change without a log entry.
          if(input.action==='reset'){
            await tx`select private.append_activity(${input.organizationId}::uuid,null,'person',${input.personId}::uuid,'STAFF_PASSWORD_RESET','Reset staff login password')`;
          }
          // Revoke every existing login of this identity (refresh tokens cascade with
          // their session), so whoever held the old password cannot keep refreshing.
          // Runs before the Auth call so an Auth failure rolls the revocation back too.
          await tx`delete from auth.sessions where user_id = ${userId}::uuid`;
          // A password set by someone else is temporary: force a change at next sign-in.
          const {error}=await auth.auth.admin.updateUserById(userId,{password:input.password,app_metadata:{must_change_password:true}});
          if(error)throw new StaffError('staff_auth_update_failed');
        } else {
          // Disabled until application commit succeeds: an interrupted provision
          // cannot grant a usable account without a completed membership.
          const {data,error}=await auth.auth.admin.createUser({email:input.email,password:input.password,email_confirm:true,ban_duration:'876000h',app_metadata:{must_change_password:true}});
          if(error)throw new StaffError(error.code==='email_exists'?'staff_email_exists':'staff_auth_create_failed');
          userId=data.user.id; createdId=userId;
        }
        if(input.action==='provision') {
          const [row]=await tx`select private.finish_staff_account(${input.organizationId}::uuid,${input.personId}::uuid,${userId}::uuid,${input.email},${input.roles}::text[],${input.locationIds}::uuid[],${tx.json(input.profile)}::jsonb) as person_id`;
          personId=row.person_id;
        }
      });
      if(createdId){
        const {error}=await auth.auth.admin.updateUserById(createdId,{ban_duration:'none'});
        if(error)throw new StaffError('staff_provision_incomplete',503);
      }
      return {personId};
    } catch(e:any) {
      // Do not delete on an ambiguous COMMIT: that could destroy a committed
      // membership. A created identity stays banned and requires reconciliation.
      if(createdId)throw new StaffError('staff_provision_incomplete',503);
      if(e instanceof StaffError)throw e;
      if(allowed.has(e?.message))throw new StaffError(e.message,e.message==='staff_not_authorized'?403:400);
      throw new StaffError('staff_operation_failed',503);
    }
}

/**
 * The signed-in user replaces their own password. app_metadata is writable only with
 * the service role, so the forced-change flag can be cleared only by actually changing
 * the password here; the client cannot clear it on its own.
 *
 * The admin update path neither rejects the current password nor keeps the caller's
 * session: it accepts any strong-enough password and logs out every session. So the
 * new password is first checked against the stored hash (isCurrentPassword), and the
 * client signs in again with the new password afterwards.
 */
export async function changeOwnPassword(
  auth:any,actor:string,password:string,isCurrentPassword:(actor:string,password:string)=>Promise<boolean>,
):Promise<void>{
  let same:boolean;
  try { same=await isCurrentPassword(actor,password); }
  catch { throw new StaffError('staff_operation_failed',503); }
  // Re-entering the temporary (manager-known) password must not clear the flag.
  if(same)throw new StaffError('staff_same_password');
  const {error}=await auth.auth.admin.updateUserById(actor,{password,app_metadata:{must_change_password:false}});
  if(!error)return;
  if(error.code==='weak_password')throw new StaffError('staff_weak_password');
  throw new StaffError('staff_auth_update_failed',503);
}

/** Per-caller allowance shared by all function instances (see private.consume_rate_limit). */
export const STAFF_RATE_LIMIT = {requests: 10, windowSeconds: 60};

export async function consumeStaffRateLimit(sql:any,actor:string):Promise<boolean>{
  try {
    const [row]=await sql`select private.consume_rate_limit(${actor}::uuid,'staff-accounts',${STAFF_RATE_LIMIT.requests},${STAFF_RATE_LIMIT.windowSeconds}) as allowed`;
    return row?.allowed===true;
  } catch(e:any) {
    // Rate limiting is defence in depth: if its migration is not applied yet (undefined
    // function), do not take staff management down with it. Any other error fails closed.
    if(e?.code==='42883')return true;
    throw new StaffError('staff_operation_failed',503);
  }
}
