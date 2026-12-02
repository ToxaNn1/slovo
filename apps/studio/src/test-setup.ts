import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

afterEach(() => {
  cleanup();
  // The studio keeps form drafts in localStorage; each test starts without them.
  localStorage.clear();
});

// jsdom has no scrolling; the router scrolls to the top on every navigation.
window.scrollTo = () => undefined;
