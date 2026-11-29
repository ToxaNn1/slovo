/** Follows the phone's light or dark mode: <html data-theme> picks the tokens in styles.css. */
export function followSystemTheme(root: HTMLElement = document.documentElement) {
  const dark = window.matchMedia('(prefers-color-scheme: dark)');
  const apply = () => {
    root.dataset['theme'] = dark.matches ? 'dark' : 'light';
  };
  apply();
  dark.addEventListener('change', apply);
}
