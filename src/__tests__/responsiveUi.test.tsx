import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppContext, type AppContextType } from '../context/AppContext';
import { Modal } from '../components/common/Modal';
import { AppShell } from '../components/layout/AppShell';
import { PeopleView } from '../components/views/PeopleView';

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
  (globalThis as any).document = { body: { style: { overflow: '' } } };
});

const base = {
  organization: { id: 'org', name: 'The 18th Place', code: 'lom' },
  currentUser: { id: 'owner', name: 'Owner', roles: ['owner'], assignedLocationIds: [] },
  locations: [], spaces: [], people: [], bookings: [], currentLocationId: null, activeLocation: null,
  setCurrentLocationId() {},
} as unknown as AppContextType;

async function render(node: React.ReactNode, value = base) {
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = create(<AppContext.Provider value={value}>{node}</AppContext.Provider>);
  });
  return tree;
}

const withClass = (tree: ReactTestRenderer, value: string) => tree.root.findAll(
  node => typeof node.props.className === 'string' && node.props.className.includes(value),
);

describe('responsive UI foundation', () => {
  it('keeps shared modal content inside the dynamic viewport with an internal scroll region', async () => {
    const tree = await render(<Modal isOpen onClose={() => {}} title="Dialog">Content</Modal>);
    const dialog = tree.root.findByProps({ role: 'dialog' });
    expect(dialog.props.className).toContain('100dvh');
    expect(dialog.props.className).toContain('min-h-0');
    expect(withClass(tree, 'overflow-y-auto').length).toBe(1);
    expect(withClass(tree, 'scroll-pb-24').length).toBe(1);
    const close = tree.root.findByProps({ 'aria-label': 'Đóng' });
    expect(close.props.className).toContain('min-h-11');
    await act(async () => tree.unmount());
  });

  it('opens mobile main navigation as an off-canvas drawer without expanding the header flow', async () => {
    const tree = await render(<AppShell currentTab="today" onSelectTab={() => {}}>Ready</AppShell>);
    const toggle = tree.root.findByProps({ 'aria-controls': 'mobile-main-menu' });
    // Hamburger sits at the trailing edge of the header, on the same side the drawer
    // slides in from, in both visual position and keyboard focus order.
    const headerRow = tree.root.findByType('header').children[0] as any;
    expect(headerRow.children[headerRow.children.length - 1]).toBe(toggle);
    expect(toggle.props['aria-expanded']).toBe(false);

    await act(async () => toggle.props.onClick());

    const drawer = tree.root.findByProps({ id: 'mobile-main-menu' });
    expect(drawer.props.role).toBe('dialog');
    expect(drawer.props['aria-modal']).toBe('true');
    expect(drawer.props.className).not.toContain('fixed');
    expect(drawer.props.className).toContain('right-0');
    expect(drawer.props.className).toContain('transition-transform');
    expect(drawer.findAllByType('button').some(button => button.children.includes('Đăng xuất'))).toBe(true);
    expect((globalThis as any).document.body.style.overflow).toBe('hidden');
    expect(withClass(tree, 'overflow-x-clip').length).toBe(1);

    const mobileNav = drawer.findByProps({ 'aria-label': 'Điều hướng chính trên di động' });
    const firstNavButton = mobileNav.findAllByType('button')[0];
    expect(firstNavButton).toBeDefined();
    await act(async () => firstNavButton.props.onClick());
    expect(tree.root.findAllByProps({ id: 'mobile-main-menu' }).length).toBe(0);
    expect((globalThis as any).document.body.style.overflow).toBe('');

    await act(async () => tree.unmount());
  });

  it('closes the mobile drawer when the viewport crosses the desktop breakpoint', async () => {
    const listeners = new Set<(event: { matches: boolean }) => void>();
    const media = {
      matches: false,
      addEventListener: (_: string, fn: (event: { matches: boolean }) => void) => listeners.add(fn),
      removeEventListener: (_: string, fn: (event: { matches: boolean }) => void) => listeners.delete(fn),
    };
    (globalThis as any).window.matchMedia = () => media;
    try {
      const tree = await render(<AppShell currentTab="today" onSelectTab={() => {}}>Ready</AppShell>);
      const toggle = tree.root.findByProps({ 'aria-controls': 'mobile-main-menu' });
      await act(async () => toggle.props.onClick());
      expect(tree.root.findAllByProps({ id: 'mobile-main-menu' }).length).toBe(1);
      expect(listeners.size).toBe(1);

      media.matches = true;
      await act(async () => listeners.forEach((fn) => fn({ matches: true })));
      expect(tree.root.findAllByProps({ id: 'mobile-main-menu' }).length).toBe(0);
      expect(listeners.size).toBe(0);
      expect((globalThis as any).document.body.style.overflow).toBe('');
      await act(async () => tree.unmount());
    } finally {
      delete (globalThis as any).window.matchMedia;
    }
  });

  it('caps shell-level desktop content at 1920px instead of constraining it to max-w-7xl', async () => {
    const tree = await render(<AppShell currentTab="today" onSelectTab={() => {}}>Ready</AppShell>);
    expect(withClass(tree, 'max-w-7xl').length).toBe(0);

    const headerRow = tree.root.findByType('header').children[0] as any;
    const desktopNav = tree.root.findByType('nav');
    const main = tree.root.findByType('main');
    const footerInner = tree.root.findByType('footer').children[0] as any;

    for (const container of [headerRow, desktopNav, main, footerInner]) {
      expect(container.props.className).toContain('w-full');
      expect(container.props.className).toContain('max-w-[1920px]');
      expect(container.props.className).toContain('mx-auto');
    }
    await act(async () => tree.unmount());
  });

  it('gives People provisioning controls mobile touch height and keeps actions reachable', async () => {
    const tree = await render(<PeopleView />, {
      ...base,
      addPerson: async () => {},
      updatePerson: async () => {},
      provisionStaff: async () => {},
      resetStaffPassword: async () => {},
    });

    const addButton = tree.root.findAllByType('button').find(button =>
      typeof button.props.className === 'string' && button.props.className.includes('bg-indigo-600'),
    );
    expect(addButton).toBeDefined();
    expect(addButton!.props.className).toContain('min-h-11');
    await act(async () => addButton!.props.onClick());

    const profileControls = tree.root.findAllByType('input').filter(input => input.props.type !== 'checkbox');
    expect(profileControls.length).toBeGreaterThan(0);
    expect(profileControls.every(input => input.props.className.includes('min-h-11'))).toBe(true);

    const loginToggle = tree.root.findAllByType('input').find(input => input.props.type === 'checkbox');
    expect(loginToggle).toBeDefined();
    await act(async () => loginToggle!.props.onChange({ target: { checked: true } }));

    const password = tree.root.findByProps({ id: 'staff-password' });
    expect(password.props.className).toContain('min-h-11');
    expect(withClass(tree, 'sticky bottom-0').length).toBe(1);
    const actionButtons = withClass(tree, 'sticky bottom-0')[0].findAllByType('button');
    expect(actionButtons.every(button => button.props.className.includes('min-h-11'))).toBe(true);
    await act(async () => tree.unmount());
  });
});
