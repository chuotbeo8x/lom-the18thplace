import { describe, it, expect } from 'vitest';
import { canCompleteTask } from '../services/supabaseTaskService';
import { createBootstrapRefresh } from '../services/bootstrapRefresh';
import { hasCapabilityWithLocation, hasCapability } from '../services/permissionService';
import type { Person } from '../types';
const person = (roles: Person['roles'], assignedLocationIds: string[] = []): Person => ({ id: 'u',organizationId:'o',name:'U',email:'',phone:'',status:'active',roles,assignedLocationIds,createdAt:'',updatedAt:'' });
describe('authorization refresh', () => {
  it('requires explicit locations for non-admins', () => { expect(hasCapabilityWithLocation(person(['reception']),'manageBookings','L')).toBe(false); });
  it('does not elevate roles through capability overrides', () => { expect(hasCapability({...person(['accountant'],['L']),capabilities:['managePeople']},'managePeople')).toBe(false); });
  it('restricts people administration to organization admins', () => { expect(hasCapability(person(['location_manager'],['L']),'managePeople')).toBe(false); });
  it('keeps owner/admin access across locations', () => { for(const role of ['owner','admin'] as const) expect(hasCapabilityWithLocation(person([role]),'manageBookings','L')).toBe(true); });
  it('discards an old auth snapshot and out-of-order responses', async () => {
    const pending: ((v:string)=>void)[]=[]; const values:string[]=[];
    const controller=createBootstrapRefresh(()=>new Promise<string>(r=>pending.push(r)),v=>values.push(v),()=>{});
    const old=controller.refresh();controller.invalidate();const fresh=controller.refresh();
    pending[1]('new account');await fresh;pending[0]('old account');await old;
    expect(values).toEqual(['new account']);
  });
  it('does not publish after unmount or publish stale errors', async () => {
    let reject!: (e:Error)=>void; const errors:unknown[]=[];
    const controller=createBootstrapRefresh(()=>new Promise<string>((_,r)=>reject=r),()=>{},e=>errors.push(e));
    const request=controller.refresh();controller.stop();reject(new Error('old failure'));await request;expect(errors).toEqual([]);
  });
  it('matches the trusted post-checkout task completion prerequisite', () => {
    const task:any={status:'todo',systemKey:'booking_post_checkout',bookingId:'b'};
    expect(canCompleteTask(task,[{id:'b',bookingStatus:'checked_in'} as any])).toBe(false);
    expect(canCompleteTask(task,[{id:'b',bookingStatus:'checked_out'} as any])).toBe(true);
    expect(canCompleteTask({...task,status:'completed'},[])).toBe(false);
  });
});
