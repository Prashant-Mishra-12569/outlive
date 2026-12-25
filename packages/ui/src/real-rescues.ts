/**
 * The one switch for rescues with real money, on the website and in the extension. It is off, and then the choice
 * "Real money" is visible but locked. To switch it on for a build of your own: VITE_REAL_RESCUES=on npm run web
 */
export const REAL_RESCUES: boolean = import.meta.env.VITE_REAL_RESCUES === 'on';
