/**
 * The one switch for rescues with real money, on the website and in the extension. It is on. When something is wrong,
 * build and publish with VITE_REAL_RESCUES=off: the choice "Real money" stays visible, and nobody can use it.
 */
export const REAL_RESCUES: boolean = import.meta.env.VITE_REAL_RESCUES !== 'off';
