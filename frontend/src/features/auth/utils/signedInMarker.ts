const KEY = 'officehub.signed-in';

export const signedInMarker = {
  set: () => localStorage.setItem(KEY, '1'),
  clear: () => localStorage.removeItem(KEY),
  isSet: () => localStorage.getItem(KEY) === '1',
};
