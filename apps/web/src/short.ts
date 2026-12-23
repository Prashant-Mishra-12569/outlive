import { amount } from '@outlive/ui';

/** A cost with two decimals, rounded up, so that we never promise too little. */
export const short = (stroops: bigint) => amount((stroops + 99_999n) / 100_000n, 2);
