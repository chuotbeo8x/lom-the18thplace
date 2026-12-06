import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppContext, type AppContextType } from '../context/AppContext';
import { SearchableSelect } from '../components/common/SearchableSelect';
import { TasksView } from '../components/views/TasksView';

let tree: ReactTestRenderer | undefined;
const originalAct = (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
const originalWindow = globalThis.window;
const originalDocument = globalThis.document;
beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  (globalThis as any).window = new EventTarget();
  (globalThis as any).document = { body: { style: { overflow: '' } } };
});
afterEach(async () => {
  await act(async () => tree?.unmount()); tree = undefined;
  for (const [key,value] of [['window',originalWindow],['document',originalDocument],['IS_REACT_ACT_ENVIRONMENT',originalAct]]) {
    if(value===undefined)delete (globalThis as any)[key];else (globalThis as any)[key]=value;
  }
});
const stamp='2026-09-13T00:00:00.000Z';
const worker={id:'hk',organizationId:'org',name:'Housekeeping',roles:['housekeeping'],assignedLocationIds:['loc'],status:'active',createdAt:stamp,updatedAt:stamp};
const manager={...worker,id:'manager',name:'Manager',roles:['location_manager']};
const task={id:'turnover',organizationId:'org',locationId:'loc',spaceId:'room',bookingId:'booking',systemKey:'booking_post_checkout',title:'Turnover',description:'Prepare room',type:'housekeeping',priority:'normal',status:'todo',dueAt:stamp,checklist:[],createdAt:stamp,updatedAt:stamp};
const makeContext=(overrides:any={}):AppContextType=>({organization:{id:'org'},currentUser:manager,locations:[{id:'loc',name:'Location',timezone:'Asia/Ho_Chi_Minh'}],currentLocationId:'loc',tasks:[task],bookings:[{id:'booking',bookingStatus:'checked_out'}],people:[manager,worker,{...worker,id:'other',assignedLocationIds:['other-loc']}],spaces:[{id:'room',locationId:'loc',name:'Room'}],updateTask:vi.fn(async()=>{}),completeTask:vi.fn(async()=>{}),...overrides} as any);
const render=async(value:AppContextType)=>{await act(async()=>{const node=<AppContext.Provider value={value}><TasksView/></AppContext.Provider>;if(tree)tree.update(node);else tree=create(node);});};
const assignments=()=>tree!.root.findAllByType(SearchableSelect).filter(n=>n.props['aria-label']==='Phân công: Turnover');

describe('Final acceptance: generated work can reach its authorized worker',()=>{
  it('allows the scoped manager to assign the existing generated Task without changing its lifecycle',async()=>{
    const value=makeContext();await render(value);
    expect(assignments()).toHaveLength(1);
    const options=assignments()[0].props.options.map(n=>n.value);
    expect(options).toContain('hk');expect(options).not.toContain('other');
    await act(async()=>{assignments()[0].props.onChange('hk');});
    expect(value.updateTask).toHaveBeenCalledWith({...task,assignedTo:'hk'});
    expect(value.completeTask).not.toHaveBeenCalled();
  });
  it.each(['housekeeping','security','reception','maintenance','collaborator','accountant'])('does not expose assignment administration to %s',async(role)=>{
    await render(makeContext({currentUser:{...worker,roles:[role]}}));expect(assignments()).toHaveLength(0);
  });
  it('removes the assignment control when scope or role is revoked while the screen stays mounted',async()=>{
    await render(makeContext());expect(assignments()).toHaveLength(1);
    await render(makeContext({currentUser:{...manager,assignedLocationIds:[]}}));expect(assignments()).toHaveLength(0);
    await render(makeContext({currentUser:{...manager,roles:['housekeeping']}}));expect(assignments()).toHaveLength(0);
  });
  it('uses the latest canonical Task after provider refresh and preserves its completed state',async()=>{
    await render(makeContext());expect(assignments()).toHaveLength(1);
    await render(makeContext({tasks:[{...task,status:'completed',assignedTo:'hk'}]}));expect(assignments()).toHaveLength(0);
  });
});
