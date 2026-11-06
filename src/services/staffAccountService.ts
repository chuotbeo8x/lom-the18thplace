import { requireSupabase } from '../lib/supabase';
import type { Person } from '../types';
const messages: Record<string,string> = {
  staff_not_authenticated:'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
  staff_not_authorized:'Chỉ Chủ sở hữu hoặc Quản trị viên mới có thể cấp tài khoản.',
  staff_owner_required:'Chỉ Chủ sở hữu được quản lý quyền Owner/Admin.',
  staff_email_exists:'Email đã có tài khoản. Không thể cấp lại cho nhân sự này.',
  staff_email_other_person:'Email đang thuộc hồ sơ nhân sự khác.',
  staff_invitation_other_person:'Email đang có lời mời dành cho nhân sự khác.',
  staff_already_active:'Nhân sự đã có tài khoản hoạt động. Dùng Đặt lại mật khẩu nếu cần.',
  staff_no_account:'Nhân sự chưa có tài khoản để đặt lại mật khẩu.',
  staff_shared_account:'Tài khoản có liên kết ở tổ chức khác; không thể đổi mật khẩu tại đây.',
  staff_email_mismatch:'Email đăng nhập không khớp tài khoản đã liên kết.',
  staff_self_reset:'Hãy dùng chức năng đổi mật khẩu cá nhân cho tài khoản của bạn.',
  staff_locations_required:'Vui lòng chọn ít nhất một cơ sở được truy cập.',
  staff_invalid_password:'Mật khẩu tạm cần từ 12 đến 128 ký tự.',
  staff_same_password:'Mật khẩu mới phải khác mật khẩu tạm.',
  staff_weak_password:'Mật khẩu mới quá yếu. Hãy dùng mật khẩu dài hơn, khó đoán hơn.',
  staff_rate_limited:'Bạn thao tác quá nhanh. Vui lòng đợi một phút rồi thử lại.',
  staff_provision_incomplete:'Cấp tài khoản chưa hoàn tất. Tài khoản mới có thể vẫn bị khóa; cần quản trị hệ thống kiểm tra trước khi thử lại.',
};
export async function staffAccount(action:'provision'|'reset',person:Omit<Person,'id'|'createdAt'|'updatedAt'> & {id?:string},password:string):Promise<string>{
  const {data,error}=await requireSupabase().functions.invoke('staff-accounts',{body:{action,organizationId:person.organizationId,personId:person.id??null,email:person.email,password,roles:person.roles,locationIds:person.assignedLocationIds,profile:{name:person.name,phone:person.phone,avatar:person.avatar??'',availabilityNote:person.availabilityNote??''}}});
  if(error){
    let code='';try{code=(await error.context?.json())?.error??'';}catch{/* do not surface raw server errors */}
    throw new Error(messages[code]??'Không thể thực hiện thao tác tài khoản. Kiểm tra thông tin và thử lại.');
  }
  return data.personId;
}

/**
 * Replace the signed-in user's own password (required after a temporary password).
 * The server clears the forced-change flag; the server-side change also signs out
 * every session (including this one), so sign in again with the new password.
 */
export async function changeOwnPassword(password:string):Promise<void>{
  const client=requireSupabase();
  const {data:sessionData}=await client.auth.getSession();
  const email=sessionData.session?.user.email;
  const {error}=await client.functions.invoke('staff-accounts',{body:{action:'self_password',password}});
  if(error){
    let code='';try{code=(await error.context?.json())?.error??'';}catch{/* do not surface raw server errors */}
    throw new Error(messages[code]??'Không thể đổi mật khẩu. Vui lòng thử lại.');
  }
  const signIn=email?await client.auth.signInWithPassword({email,password}):{error:new Error('no email')};
  if(signIn.error){
    // The old session is revoked: drop it locally so the login screen is shown.
    await client.auth.signOut({scope:'local'});
    throw new Error('Đã đổi mật khẩu. Vui lòng đăng nhập lại bằng mật khẩu mới.');
  }
}
