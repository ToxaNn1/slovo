import { jest } from '@jest/globals';
import { act } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { Modal, type ModalProps } from 'react-native';

/** The preset's Modal is a class: its instances carry their props. */
function isModal(value: unknown): value is { props: ModalProps } {
  return typeof value === 'object' && value !== null && 'props' in value;
}

function hasRender(value: unknown): value is { render: () => ReactNode } {
  return typeof value === 'object' && value !== null && 'render' in value;
}

/**
 * Watches every render of a Modal, so a test can say the last one is off the
 * screen, as iOS does with `onDismiss` once it has dismissed a Modal: a sheet
 * says `onDismissed` only then.
 */
export function watchModals(): { gone: () => Promise<void> } {
  const prototype: unknown = Modal.prototype;
  if (!hasRender(prototype)) throw new Error('The Modal of the Jest preset is not a class');
  const render = jest.spyOn(prototype, 'render');
  return {
    gone: async () => {
      const modal = render.mock.contexts.at(-1);
      if (!isModal(modal)) throw new Error('No Modal has rendered');
      await act(() => {
        modal.props.onDismiss?.();
      });
    },
  };
}
