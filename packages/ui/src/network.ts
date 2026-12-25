import deployment from '../../../deployments/testnet.json';

/** Where our page is online. The extension also accepts the same page on localhost, in case this one is gone. */
export const SITE = 'https://outlive-stellar.vercel.app';

/** Everything here is testnet only. */
export const NETWORK = {
  name: 'Stellar testnet',
  // The same text as Networks.TESTNET in the Stellar SDK, without loading the whole SDK for it.
  passphrase: 'Test SDF Network ; September 2015',
  rpc: [deployment.rpcUrl],
  /** Rescues of passkey wallets. It can only move tokens. */
  rescueContract: deployment.contracts.rescue.id,
  /** Our older contract, which runs any call. Only the sample app uses it. */
  exitContract: deployment.contracts.exit.id,
};
/** Our own app without a website, with test money from an account that nobody has the key of. */
export const SAMPLE = {
  app: deployment.sampleApp.id,
  token: deployment.sampleApp.token,
  saver: deployment.sampleApp.saver,
  realExit: deployment.sampleApp.exitTx,
};
/** Phoenix's own code on testnet, with test XLM and a token that we made up. */
export const SAMPLE_POOL = { pool: deployment.samplePool.id, token: deployment.samplePool.token };
/** Phoenix itself is on mainnet. Its page calls Phoenix's own contracts, never ours. */
export const MAINNET = {
  name: 'Stellar mainnet',
  passphrase: 'Public Global Stellar Network ; September 2015',
  rpc: ['https://mainnet.sorobanrpc.com', 'https://rpc.lightsail.network', 'https://soroban-rpc.mainnet.stellar.gateway.fm'],
};
export const accountLink = (address: string, network: 'testnet' | 'public') => `https://stellar.expert/explorer/${network}/account/${address}`;
export const txLink = (hash: string, network: 'testnet' | 'public' = 'testnet') => `https://stellar.expert/explorer/${network}/tx/${hash}`;

/** 1002500000 with 7 decimals becomes 100.25. Never rounded. */
export function amount(value: bigint, decimals = 7): string {
  const digits = value.toString().padStart(decimals + 1, '0');
  const whole = digits.slice(0, digits.length - decimals).replace(/\B(?=(\d{3})+$)/g, ',');
  const part = digits.slice(digits.length - decimals).replace(/0+$/, '');
  return `${whole}.${part.padEnd(2, '0')}`;
}
