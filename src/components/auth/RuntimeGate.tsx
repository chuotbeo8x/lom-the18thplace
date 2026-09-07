import React, { FormEvent, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { SupabaseOrganizationMembershipRepository } from '../../repositories/supabase/SupabaseOrganizationMembershipRepository';
import { Capability, PersonRole } from '../../types';
import { supabaseAuthService } from '../../services/supabaseAuthService';

export interface RuntimeIdentity {
  userId: string;
  organizationId: string;
  personId: string;
  roles: PersonRole[];
  capabilities?: Capability[];
  assignedLocationIds: string[];
}

const membershipRepo = new SupabaseOrganizationMembershipRepository();

export const RuntimeGate: React.FC<{ children: (identity: RuntimeIdentity) => React.ReactNode }> = ({ children }) => {
  const [loading, setLoading] = useState(true);
  const [userId, setUserId] = useState<string | null>(null);
  const [identity, setIdentity] = useState<RuntimeIdentity | null>(null);
  const [bootstrapAllowed, setBootstrapAllowed] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [organizationName, setOrganizationName] = useState('The 18th Place');
  const [organizationCode, setOrganizationCode] = useState('the18thplace');
  const [personName, setPersonName] = useState('');
  const [error, setError] = useState<string | null>(null);

  const resolveIdentity = async (nextUserId: string | null) => {
    setUserId(nextUserId);
    setIdentity(null);
    setBootstrapAllowed(false);
    if (!nextUserId) { setLoading(false); return; }

    let memberships = await membershipRepo.getByUserId(nextUserId);
    if (memberships.length === 0) {
      await supabaseAuthService.claimMembershipInvitation();
      memberships = await membershipRepo.getByUserId(nextUserId);
    }

    const membership = memberships[0];
    if (membership) {
      setIdentity({
        userId: nextUserId,
        organizationId: membership.organizationId,
        personId: membership.personId,
        roles: membership.roles,
        capabilities: membership.capabilities,
        assignedLocationIds: membership.assignedLocationIds,
      });
    } else {
      setBootstrapAllowed(await supabaseAuthService.canBootstrapOrganization());
    }
    setLoading(false);
  };

  useEffect(() => {
    let mounted = true;
    void supabaseAuthService.getSession().then((session) => {
      if (mounted) void resolveIdentity(session?.user.id ?? null);
    }).catch((cause) => {
      if (mounted) { setError(cause instanceof Error ? cause.message : 'Không thể đọc phiên đăng nhập.'); setLoading(false); }
    });
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      if (mounted) void resolveIdentity(session?.user.id ?? null);
    });
    return () => { mounted = false; data.subscription.unsubscribe(); };
  }, []);

  const handlePassword = async (event: FormEvent) => {
    event.preventDefault(); setError(null); setLoading(true);
    try {
      if (mode === 'signup') await supabaseAuthService.signUpWithPassword(email, password);
      else await supabaseAuthService.signInWithPassword(email, password);
      const session = await supabaseAuthService.getSession();
      await resolveIdentity(session?.user.id ?? null);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Đăng nhập thất bại.'); setLoading(false); }
  };

  const handleBootstrap = async (event: FormEvent) => {
    event.preventDefault(); setError(null); setLoading(true);
    try {
      const result = await supabaseAuthService.bootstrapFirstOrganization({ organizationName, organizationCode, personName, personEmail: email || undefined });
      if (!userId) throw new Error('Phiên đăng nhập không còn hợp lệ.');
      setIdentity({ userId, organizationId: result.organization_id, personId: result.person_id, roles: ['owner'], assignedLocationIds: [] });
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Không thể khởi tạo tổ chức.'); }
    finally { setLoading(false); }
  };

  if (loading) return <div className="min-h-screen grid place-items-center bg-slate-50 text-slate-600">Đang khởi tạo LOM…</div>;
  if (identity) return <>{children(identity)}</>;

  if (userId && bootstrapAllowed) return (
    <div className="min-h-screen grid place-items-center bg-slate-50 p-6">
      <form onSubmit={handleBootstrap} className="w-full max-w-md rounded-2xl bg-white p-6 shadow-sm border border-slate-200 space-y-4">
        <div><h1 className="text-xl font-semibold">Khởi tạo Location Operations Management</h1><p className="text-sm text-slate-500 mt-1">Tài khoản đầu tiên sẽ trở thành Owner.</p></div>
        <input className="w-full rounded-lg border px-3 py-2" value={organizationName} onChange={(e) => setOrganizationName(e.target.value)} placeholder="Tên tổ chức" required />
        <input className="w-full rounded-lg border px-3 py-2" value={organizationCode} onChange={(e) => setOrganizationCode(e.target.value)} placeholder="Mã tổ chức" required />
        <input className="w-full rounded-lg border px-3 py-2" value={personName} onChange={(e) => setPersonName(e.target.value)} placeholder="Tên của bạn" required />
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button className="w-full rounded-lg bg-slate-900 px-4 py-2 text-white" type="submit">Tạo workspace</button>
      </form>
    </div>
  );

  if (userId) return (
    <div className="min-h-screen grid place-items-center bg-slate-50 p-6">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-sm border border-slate-200 space-y-4 text-center">
        <div><h1 className="text-xl font-semibold">Chưa được cấp quyền truy cập</h1><p className="text-sm text-slate-500 mt-2">Tài khoản này chưa có membership hoặc lời mời hợp lệ cho The 18th Place.</p></div>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button className="w-full rounded-lg border px-4 py-2 text-sm" type="button" onClick={() => void supabaseAuthService.signOut()}>Đăng xuất</button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen grid place-items-center bg-slate-50 p-6">
      <form onSubmit={handlePassword} className="w-full max-w-md rounded-2xl bg-white p-6 shadow-sm border border-slate-200 space-y-4">
        <div><h1 className="text-xl font-semibold">The 18th Place LOM</h1><p className="text-sm text-slate-500 mt-1">Đăng nhập để quản lý vận hành địa điểm.</p></div>
        <input className="w-full rounded-lg border px-3 py-2" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" required />
        <input className="w-full rounded-lg border px-3 py-2" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Mật khẩu" minLength={6} required />
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button className="w-full rounded-lg bg-slate-900 px-4 py-2 text-white" type="submit">{mode === 'signin' ? 'Đăng nhập' : 'Tạo tài khoản'}</button>
        <button className="w-full text-sm text-slate-600" type="button" onClick={() => setMode(mode === 'signin' ? 'signup' : 'signin')}>{mode === 'signin' ? 'Chưa có tài khoản? Đăng ký' : 'Đã có tài khoản? Đăng nhập'}</button>
        <button className="w-full rounded-lg border px-4 py-2 text-sm" type="button" onClick={() => void supabaseAuthService.signInWithGoogle().catch((cause) => setError(cause instanceof Error ? cause.message : 'Google sign-in thất bại.'))}>Tiếp tục với Google</button>
      </form>
    </div>
  );
};
