import { BadSiteName, NoPasskey, Stop, type StopCode } from '@outlive/core';
import { amount, type Message } from '@outlive/ui';

/** Nothing is ever sent from this extension, so "nothing moved" is always true here. */
export const STOPS: Record<StopCode, Message> = {
  NO_WALLET: {
    title: 'We could not work out your wallet address',
    text: 'Your passkey works. But this wallet team used its own private name for addresses. If you know your wallet address, paste it here.',
  },
  UNKNOWN_WALLET_CODE: {
    title: 'We do not know this wallet type yet',
    text: 'We found something at the address of your passkey, but we do not know its type, so we stopped. Nothing moved. If you know your wallet address, paste it here.',
  },
  UNSUPPORTED_RULES: {
    title: 'This passkey cannot move the tokens alone',
    text: 'This wallet has extra rules, or it belongs to another passkey. Nothing moved.',
  },
  PASSKEY_REMOVED: {
    title: 'This wallet does not know your passkey any more',
    text: 'We found the wallet, but your passkey is not in it. Somebody took it out, so nobody can open the wallet with it. We cannot change that. Nothing moved.',
  },
  PASSKEY_REPLACED: {
    title: 'The key inside this wallet is not yours any more',
    text: 'Your passkey works, but this wallet now holds another key in its place. Some old wallets have a publicly known weakness: anybody can replace the passkey. We cannot undo that, and we moved nothing. If the wallet still has money in it, write to the team that made it.',
  },
  BAD_PLAN: { title: 'This does not fit together', text: 'Please check your tokens and amounts. Nothing moved.' },
  NEW_WALLET_MISSING: {
    title: 'Your new wallet needs a few XLM first',
    text: 'A new Stellar wallet must hold a few XLM before it can receive tokens. Send some to it, then try again.',
  },
  NEW_WALLET_CANNOT_HOLD: {
    title: 'Your new wallet must accept this token first',
    text: 'Go to the Outlive page and press the "Add" button there. Then come back and try again.',
  },
  NEW_WALLET_TOO_POOR: {
    title: 'Your new wallet needs more XLM first',
    text: 'Nobody used your old wallet for some months, so Stellar put it to sleep. Waking it up costs more than your new wallet holds. Send XLM to your new wallet, then try again.',
  },
  TOKEN_STUCK: {
    title: 'One token does not move',
    text: 'Its maker may have locked it. Take it out of the list above. The other tokens can move without it.',
  },
  TRIAL_FAILED: { title: 'We tried it and it did not work', text: 'We tried the rescue and it did not work, so we stopped. Nothing moved.' },
  TRIAL_DIFFERS: {
    title: 'We tried it and something was not right',
    text: 'The trial did something we did not expect, so we stopped. Nothing moved.',
  },
  REWARDS_FIRST: { title: 'Rewards are waiting for you', text: 'Take them first. They are gone when the stake ends. Nothing moved.' },
  PRICE_MOVED: { title: 'The price moved', text: 'Look again to get a new offer. Nothing moved.' },
  COST_TOO_HIGH: { title: 'The network cost is far too high', text: 'Something is wrong with this connection, so we stopped. Nothing moved.' },
  WRONG_PASSKEY: { title: 'This is not the passkey of this wallet', text: 'Nothing moved. Try again with the passkey you used before.' },
  BAD_APPROVAL: { title: 'The approval does not fit', text: 'We stopped. Nothing moved. Please start again.' },
  SEND_FAILED: { title: 'Stellar did not accept it', text: 'Nothing moved. Please try again.' },
  NOT_CONFIRMED: { title: 'Stellar has not confirmed it yet', text: 'Check the transaction before you try again.' },
  WRONG_CLOCK: { title: 'The clocks do not agree', text: 'The time on Stellar and on this computer are more than a day apart, so we stopped. Nothing moved. Check the date of your computer, then try again.' },
  NOT_AGREED: { title: 'Two connections do not say the same', text: 'We ask two different connections to Stellar about real money. They disagree, so we stopped. Nothing moved. Try again in a minute.' },
  TOO_FEW_CONNECTIONS: { title: 'We need two connections to Stellar', text: 'For real money we ask two, so that a wrong one is noticed. Less than two answered. Nothing moved. Check your internet and try again in a minute.' },
  NO_CONNECTION: { title: 'We cannot reach Stellar', text: 'Check your internet and try again. Nothing moved.' },
};

/** A dead address can be bought by a stranger, who then waits there for old visitors. */
export const STILL_ANSWERS: Message = {
  title: 'This site still answers',
  text: 'Is it really still your old wallet? Somebody else may own this address now. If anything looks different, do not use your passkey there. If it is your old wallet and you can still log in, move your tokens there.',
};
/** The price for waking an old wallet went up between two trials. */
export const COST_CHANGED: Message = {
  title: 'The cost went up',
  text: 'Nothing moved. Look at the new cost above, then press "Move these tokens" again.',
};
export const NOT_ALLOWED: Message = {
  title: 'We need your permission for this one address',
  text: 'Without it, the browser does not let us use the passkey of that site. We give it back at the end.',
};
export const NOT_A_SITE: Message = {
  title: 'This does not look like a site address',
  text: 'Type it like the address bar did, for example wallet-name.com',
};

/** Turns anything that went wrong into plain words. */
export function explain(error: unknown, step: 'find' | 'move'): Message {
  if (error instanceof Stop) {
    const detail = error.detail ?? error.message;
    const { title, text } = STOPS[error.code];
    const needs = error.code === 'NEW_WALLET_TOO_POOR' && /^\d+$/.test(detail) ? ` It needs about ${amount(BigInt(detail))} XLM.` : '';
    return { title, text: text + needs, detail: `${error.code}: ${detail}` };
  }
  if (error instanceof BadSiteName) return { ...NOT_A_SITE, detail: error.message };
  if (error instanceof NoPasskey) {
    return step === 'move'
      ? { title: 'The passkey was not used', text: 'Nothing moved. Try again when you are ready.' }
      : {
        title: 'No passkey was used',
        text: 'This computer may have no passkey for that site. If you made it on your phone, choose "phone" in the next window and turn on Bluetooth on both. Also check the address: app.wallet.com and wallet.com can have different passkeys.',
      };
  }
  return {
    title: 'Something went wrong', text: 'Nothing moved. Please try again.',
    detail: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
  };
}
