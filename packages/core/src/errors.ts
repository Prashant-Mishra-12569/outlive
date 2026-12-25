/** Every way a rescue can stop. The screens turn each code into plain words. */
export type StopCode =
  | 'NO_WALLET'
  | 'UNKNOWN_WALLET_CODE'
  | 'UNSUPPORTED_RULES'
  | 'PASSKEY_REMOVED'
  | 'PASSKEY_REPLACED'
  | 'BAD_PLAN'
  | 'NEW_WALLET_MISSING'
  | 'NEW_WALLET_CANNOT_HOLD'
  | 'NEW_WALLET_TOO_POOR'
  | 'TOKEN_STUCK'
  | 'TRIAL_FAILED'
  | 'TRIAL_DIFFERS'
  | 'PRICE_MOVED'
  | 'REWARDS_FIRST'
  | 'COST_TOO_HIGH'
  | 'WRONG_PASSKEY'
  | 'BAD_APPROVAL'
  | 'SEND_FAILED'
  | 'NOT_CONFIRMED'
  | 'WRONG_CLOCK'
  | 'NOT_AGREED'
  | 'TOO_FEW_CONNECTIONS'
  | 'NO_CONNECTION';

export class Stop extends Error {
  constructor(readonly code: StopCode, message: string, readonly detail?: string) {
    super(message);
    this.name = 'Stop';
  }
}
