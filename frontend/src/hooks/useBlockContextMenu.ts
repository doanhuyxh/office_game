import { useEffect } from 'react';

const NON_TEXT_INPUT = new Set(['button', 'checkbox', 'radio', 'submit', 'reset', 'range', 'color', 'file', 'image', 'hidden']);

function isTextEditable(target: EventTarget | null) {
  if (!(target instanceof Element)) return false;
  const el = target.closest('input, textarea, [contenteditable]');
  if (!el) return false;
  if (el instanceof HTMLInputElement) return !NON_TEXT_INPUT.has(el.type);
  if (el instanceof HTMLTextAreaElement) return true;
  return (el as HTMLElement).isContentEditable;
}

export function useBlockContextMenu() {
  useEffect(() => {
    const onContextMenu = (e: MouseEvent) => {
      if (!isTextEditable(e.target)) e.preventDefault();
    };
    document.addEventListener('contextmenu', onContextMenu);
    return () => document.removeEventListener('contextmenu', onContextMenu);
  }, []);
}
