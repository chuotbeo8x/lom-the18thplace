import { supabase } from '../lib/supabase';

export interface BootstrapOrganizationInput {
  organizationName: string;
  organizationCode: string;
  personName: string;
  personEmail?: string;
  personPhone?: string;
}

export const supabaseAuthService = {
  async getSession() {
    const { data, error } = await supabase.auth.getSession();
    if (error) throw error;
    return data.session;
  },

  async signUpWithPassword(email: string, password: string) {
    const { data, error } = await supabase.auth.signUp({ email, password });
    if (error) throw error;
    return data;
  },

  async signInWithPassword(email: string, password: string) {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
    return data;
  },

  async signInWithGoogle() {
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    });
    if (error) throw error;
    return data;
  },

  async signOut() {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  },

  async claimMembershipInvitation() {
    const { data, error } = await supabase.rpc('claim_membership_invitation');
    if (error) throw error;
    return data as { organization_id: string; person_id: string; membership_id: string } | null;
  },

  async canBootstrapOrganization() {
    const { data, error } = await supabase.rpc('can_bootstrap_organization');
    if (error) throw error;
    return Boolean(data);
  },

  async bootstrapFirstOrganization(input: BootstrapOrganizationInput) {
    const { data, error } = await supabase.rpc('bootstrap_first_organization', {
      p_organization_name: input.organizationName,
      p_organization_code: input.organizationCode,
      p_person_name: input.personName,
      p_person_email: input.personEmail ?? null,
      p_person_phone: input.personPhone ?? null,
    });
    if (error) throw error;
    return data as {
      organization_id: string;
      person_id: string;
      membership_id: string;
    };
  },
};
