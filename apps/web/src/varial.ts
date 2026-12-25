import type { MoneyNetwork } from '@outlive/ui';

/** The wallet got a new name in December 2026. Many people still know the old one. */
export const VARIAL = 'Varial (formerly Freighter)';

/** The wallet app shows another network than we need. Only the person can change that. */
export class WrongNetwork extends Error {
  constructor(readonly need: MoneyNetwork) { super(`Switch ${VARIAL} to ${need.inVarial} first, then try again.`); }
}
