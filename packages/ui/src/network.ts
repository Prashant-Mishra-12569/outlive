import { Networks } from '@stellar/stellar-sdk';
import deployment from '../../../deployments/testnet.json';

/** The exit contract is on testnet only, so everything here is testnet only. */
export const NETWORK = {
  name: 'Stellar testnet',
  passphrase: Networks.TESTNET as string,
  rpc: [deployment.rpcUrl],
  exitContract: deployment.contracts.exit.id,
};
export const txLink = (hash: string) => `https://stellar.expert/explorer/testnet/tx/${hash}`;

/** 1002500000 with 7 decimals becomes 100.25. Never rounded. */
export function amount(value: bigint, decimals = 7): string {
  const digits = value.toString().padStart(decimals + 1, '0');
  const whole = digits.slice(0, digits.length - decimals).replace(/\B(?=(\d{3})+$)/g, ',');
  const part = digits.slice(digits.length - decimals).replace(/0+$/, '');
  return `${whole}.${part.padEnd(2, '0')}`;
}
