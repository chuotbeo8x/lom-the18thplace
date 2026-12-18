import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { AppContext, type AppContextType } from '../context/AppContext';
import { LocationsView } from '../components/views/LocationsView';
import { BookingsView } from '../components/views/BookingsView';
import { PeopleView } from '../components/views/PeopleView';
import { AppShell } from '../components/layout/AppShell';
import { useMutation } from '../hooks/useMutation';
import { vi as locale } from '../locales/vi';

const originalWindow = (globalThis as any).window;
const originalDocument = (globalThis as any).document;
const originalAct = (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
afterAll(() => {
  for (const [key, value] of [['window', originalWindow], ['document', originalDocument], ['IS_REACT_ACT_ENVIRONMENT', originalAct]]) {
    if (value === undefined) delete (globalThis as any)[key]; else (globalThis as any)[key] = value;
  }
});
beforeAll(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  (globalThis as any).window = { addEventListener() {}, removeEventListener() {} };
  (globalThis as any).document = { body: { style: {} } };
});
const base = {
  organization:{id:'org',name:'Org',code:'org'},currentUser:{id:'owner',name:'Owner',roles:['owner'],assignedLocationIds:[]},
  locations:[],spaces:[],people:[],bookings:[],currentLocationId:null,
} as unknown as AppContextType;
async function render(node:React.ReactNode, value=base) {
  let tree!:ReactTestRenderer;await act(async()=>{tree=create(<AppContext.Provider value={value}>{node}</AppContext.Provider>)});return tree;
}
describe('Supabase mutation UI regressions',()=>{
  it('keeps a location form open until persistence succeeds and retains it on rejection',async()=>{
    let reject!: (e:Error)=>void;let calls=0;
    const tree=await render(<LocationsView onOpenWorkspace={()=>{}}/>,{...base,addLocation:()=>{calls++;return new Promise((_,r)=>reject=r)}});
    await act(async()=>tree.root.findAllByType('button')[0].props.onClick());
    const inputs=tree.root.findAllByType('input');
    await act(async()=>{inputs[1].props.onChange({target:{value:'Location'}})});
    await act(async()=>{tree.root.findAllByType('input')[2].props.onChange({target:{value:'code'}})});
    const form=tree.root.findByType('form');let pending:Promise<void>;
    await act(async()=>{pending=form.props.onSubmit({preventDefault(){}})});
    expect(tree.root.findAllByType('form').length).toBe(1);
    await act(async()=>{void form.props.onSubmit({preventDefault(){}})});expect(calls).toBe(1);
    await act(async()=>{reject(new Error('Access revoked'));await pending!});
    expect(tree.root.findAllByType('form').length).toBe(1);
    expect(tree.root.findAllByProps({role:'alert'}).some(n=>n.children.includes(locale.messages.operationFailed))).toBe(true);
    await act(async()=>tree.unmount());
  });
  it('disables people mutations for non-admin staff',async()=>{
    const tree=await render(<PeopleView/>,{...base,currentUser:{...base.currentUser,roles:['reception'],assignedLocationIds:['L']}});
    expect(tree.root.findAllByType('button')[0].props.disabled).toBe(true);await act(async()=>tree.unmount());
  });
  it('exposes confirmation for persisted pending bookings',async()=>{
    let received:string|undefined;
    const booking:any={id:'b',locationId:'L',customer:{name:'Guest',email:'',phone:''},spaceIds:[],bookingStatus:'pending',paymentStatus:'unpaid',pricing:{totalAmount:0,currency:'VND'},guestCount:1,startDateTime:'2030-01-01',endDateTime:'2030-01-02',type:'overnight'};
    const tree=await render(<BookingsView/>,{...base,bookings:[booking],updateBookingStatus:async(_,s)=>{received=s;return {success:true}}});
    const confirm=tree.root.findAllByType('button').find(b=>b.children.includes('Xác nhận'));
    expect(confirm).toBeDefined();await act(async()=>confirm!.props.onClick());expect(received).toBe('confirmed');await act(async()=>tree.unmount());
  });
  it('does not offer Confirm on a draft booking, which the database cannot confirm directly',async()=>{
    const booking:any={id:'b',locationId:'L',customer:{name:'Guest',email:'',phone:''},spaceIds:[],bookingStatus:'draft',paymentStatus:'unpaid',pricing:{totalAmount:0,currency:'VND'},guestCount:1,startDateTime:'2030-01-01',endDateTime:'2030-01-02',type:'overnight'};
    const tree=await render(<BookingsView/>,{...base,bookings:[booking],updateBookingStatus:async()=>({success:true})});
    const buttons=tree.root.findAllByType('button');
    expect(buttons.some(b=>b.children.includes('Xác nhận'))).toBe(false);
    expect(buttons.some(b=>b.children.includes('Hủy'))).toBe(true);
    await act(async()=>tree.unmount());
  });
  it('awaits async success before closing the flow',async()=>{
    let api!:ReturnType<typeof useMutation>;let resolve!:()=>void;let closed=false;
    function Harness(){api=useMutation();return null;}
    const tree=await render(<Harness/>);let request!:Promise<boolean>;
    await act(async()=>{request=api.runMutation(async()=>{await new Promise<void>(r=>resolve=r);closed=true})});
    expect(closed).toBe(false);expect(api.mutationPending).toBe(true);
    await act(async()=>{resolve();await request});expect(closed).toBe(true);expect(api.mutationPending).toBe(false);await act(async()=>tree.unmount());
  });
  it('provides sign-out to a ready account',async()=>{
    const tree=await render(<AppShell currentTab="today" onSelectTab={()=>{}}>Ready</AppShell>);
    expect(tree.root.findAllByType('button').some(b=>b.children.includes('Đăng xuất'))).toBe(true);
    await act(async()=>tree.unmount());
  });
});
