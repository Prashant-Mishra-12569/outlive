import deployment from '../../../deployments/testnet.json';

/** The exit contract is on testnet only, so everything here is testnet only. */
export const NETWORK = {
  name: 'Stellar testnet',
  // The same text as Networks.TESTNET in the Stellar SDK, without loading the whole SDK for it.
  passphrase: 'Test SDF Network ; September 2015',
  rpc: [deployment.rpcUrl],
  exitContract: deployment.contracts.exit.id,
};
/** Our own app without a website, with test money from an account that nobody has the key of. */
export const SAMPLE = {
  app: deployment.sampleApp.id,
  token: deployment.sampleApp.token,
  saver: deployment.sampleApp.saver,
  realExit: deployment.sampleApp.exitTx,
};
export const txLink = (hash: string) => `https://stellar.expert/explorer/testnet/tx/${hash}`;

/** 1002500000 with 7 decimals becomes 100.25. Never rounded. */
export function amount(value: bigint, decimals = 7): string {
  const digits = value.toString().padStart(decimals + 1, '0');
  const whole = digits.slice(0, digits.length - decimals).replace(/\B(?=(\d{3})+$)/g, ',');
  const part = digits.slice(digits.length - decimals).replace(/0+$/, '');
  return `${whole}.${part.padEnd(2, '0')}`;
}
