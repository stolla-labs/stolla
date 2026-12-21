/** Call after mounting the dialog. Re-query controls as asynchronous results arrive. */
export function trapModalFocus(root: HTMLElement, opener: HTMLElement | null,
  close: () => void, pending: () => boolean = () => false) {
  const controls = () => Array.from(root.querySelectorAll<HTMLElement>(
    'a[href],button,input,select,textarea,[tabindex]'
  )).filter(el => el.tabIndex >= 0 && !el.matches(':disabled,input[type=hidden]') &&
    !el.closest('[hidden],[inert]') && getComputedStyle(el).display !== 'none' &&
    getComputedStyle(el).visibility !== 'hidden');
  const first = () => (controls()[0] ?? root).focus();
  function guard(event: FocusEvent) {
    if (!root.contains(event.target as Node)) first();
  }
  function key(event: KeyboardEvent) {
    if (event.isComposing || event.defaultPrevented) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      if (!pending()) close();
    }
    if (event.key !== 'Tab') return;
    const items = controls();
    const index = items.indexOf(document.activeElement as HTMLElement);
    if (index < 0 || index === (event.shiftKey ? 0 : items.length - 1)) {
      event.preventDefault();
      (items[event.shiftKey ? items.length - 1 : 0] ?? root).focus();
    }
  }
  first();
  document.addEventListener('keydown', key);
  document.addEventListener('focusin', guard);
  return () => {
    document.removeEventListener('keydown', key);
    document.removeEventListener('focusin', guard);
    opener?.focus();
  };
}
