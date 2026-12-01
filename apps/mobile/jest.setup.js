import { jest } from '@jest/globals';
// The test doubles Gesture Handler and Reanimated ship for Jest.
import 'react-native-gesture-handler/jestSetup';
import { setUpTests } from 'react-native-reanimated';

// Worklets' own test double: its web build throws where Gesture Handler 3
// asks for the UI runtime.
jest.mock('react-native-worklets', () =>
  jest.requireActual('react-native-worklets/lib/module/mock'),
);

setUpTests();

// expo-sqlite's key-value store opens a native database that jest-expo's mock
// of ExpoSQLite cannot build ("NativeDatabase is not a constructor"); this one
// keeps the app-level store in memory for the test file.
jest.mock('expo-sqlite/kv-store', () => {
  const items = new Map();
  return {
    Storage: {
      getItemSync: (key) => items.get(key) ?? null,
      setItemSync: (key, value) => {
        items.set(key, value);
      },
    },
  };
});

// iOS takes a Modal off the screen after React lets it go and then says
// `onDismiss`; a bottom sheet says `onDismissed` only then. The preset's Modal
// never says it, so this one does, once it has turned invisible.
jest.mock('react-native/Libraries/Modal/Modal', () => {
  const PresetModal = jest.requireActual('@react-native/jest-preset/jest/mocks/Modal').default;
  return {
    __esModule: true,
    default: class Modal extends PresetModal {
      componentDidUpdate(previous) {
        if (previous.visible !== false && this.props.visible === false) {
          this.props.onDismiss?.();
        }
      }
    },
  };
});
