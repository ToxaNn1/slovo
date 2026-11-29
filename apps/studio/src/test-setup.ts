import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

afterEach(() => {
  cleanup();
});

// jsdom has no scrolling; the router scrolls to the top on every navigation.
window.scrollTo = () => undefined;
