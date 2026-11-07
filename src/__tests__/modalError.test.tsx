import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { describe, expect, it } from 'vitest';
import { Modal } from '../components/common/Modal';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('Modal error', () => {
  it('announces a failed action inside the dialog, above its content', async () => {
    let tree!: ReactTestRenderer;
    await act(async () => {
      tree = create(
        <Modal isOpen onClose={() => {}} title="Giải quyết sự cố" error="Không thể cập nhật sự cố.">
          <p>Nội dung</p>
        </Modal>,
      );
    });
    const alert = tree.root.find((node) => node.type === 'p' && node.props.role === 'alert');
    expect(alert.props.children).toBe('Không thể cập nhật sự cố.');
    const dialog = tree.root.find((node) => node.props.role === 'dialog');
    const texts = JSON.stringify(dialog.findAllByType('p').map((p) => p.props.children));
    expect(texts.indexOf('Không thể cập nhật')).toBeLessThan(texts.indexOf('Nội dung'));
    await act(async () => tree.unmount());
  });

  it('renders no alert without an error', async () => {
    let tree!: ReactTestRenderer;
    await act(async () => {
      tree = create(<Modal isOpen onClose={() => {}} title="X"><p>Nội dung</p></Modal>);
    });
    expect(tree.root.findAll((node) => node.props.role === 'alert')).toHaveLength(0);
    await act(async () => tree.unmount());
  });
});
