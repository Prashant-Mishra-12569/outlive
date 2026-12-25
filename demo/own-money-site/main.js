// The screen of our private test. wallet.js does the work.
import { REAL, START, balance, connectPayer, fillWallet, made, makeWallet } from './wallet.js';

const $ = (id) => document.getElementById(id);
const link = (hash) => `https://stellar.expert/explorer/${REAL ? 'public' : 'testnet'}/tx/${hash}`;
const say = (text, wrong = false) => { $('status').textContent = text; $('status').classList.toggle('problem', wrong); };
const xlm = (n) => `${n / 10_000_000n}.${String(n % 10_000_000n).padStart(7, '0')}`.replace(/\.?0+$/, '');
let connected = false, busy = false, holds = 0n;

/** Nothing gets signed before the person has seen the cost and the whole address, and pressed the button. */
const ask = ({ what, to, cost }) => new Promise((done) => {
  $('ask-what').textContent = what;
  $('ask-cost').textContent = `${xlm(cost)} XLM`;
  $('ask-to').textContent = to;
  $('ask').hidden = false;
  $('ask-what').focus();
  say('');
  const answer = (yes) => () => { $('ask').hidden = true; if (yes) say('Look at Varial. It asks you to sign.'); done(yes); };
  $('ask-yes').onclick = answer(true);
  $('ask-no').onclick = answer(false);
});

function draw() {
  const ready = !!made?.createTx, full = ready && holds >= START;
  $('one').toggleAttribute('data-done', connected);
  $('two').toggleAttribute('data-done', ready);
  $('three').toggleAttribute('data-done', full);
  $('connect').disabled = busy;
  $('make').disabled = busy || !connected || !$('understood').checked;
  $('fill').disabled = busy || !connected || !ready;
  $('ready').hidden = !full;
  if (!full) return;
  $('balance').textContent = `${xlm(holds)} XLM`;
  $('address').textContent = made.address;
  for (const [id, hash] of [['create-link', made.createTx], ['fund-link', made.fundTx]]) { $(id).hidden = !hash || hash === 'unknown'; $(id).href = link(hash); }
}
async function run(work) {
  busy = true; draw();
  try { await work(); } catch (e) {
    $('ask').hidden = true;
    say(/NotAllowedError|AbortError/.test(`${e.name} ${e.cause?.name} ${e.message}`) ? 'The passkey was not used. Nothing happened, so you can try again.' : `That did not work: ${e.message}`, true);
  } finally { busy = false; draw(); }
}
const read = async () => { if (made?.createTx) holds = await balance(); };

$('understood').onchange = draw;
$('connect').onclick = () => run(async () => {
  $('payer').querySelector('code').textContent = await connectPayer();
  $('payer').hidden = false;
  connected = true;
  await read();
  say('Is this the account that you see in Varial? Compare the whole address.');
});
$('make').onclick = () => run(async () => {
  say('Your browser asks for your passkey now.');
  await makeWallet({ ask, onPasskey: () => say('Thank you. We work out the cost now.') });
  await read();
  say('The passkey wallet is on Stellar now.');
});
$('fill').onclick = () => run(async () => {
  say('We work out the cost now.');
  await fillWallet({ ask });
  await read();
  say(`${xlm(holds)} XLM are in it. That is all it gets.`);
});

// The page is for one person, who has the link with this ending. It keeps others from putting money in by mistake.
if (location.hash === '#our-own-test') {
  $('closed').hidden = true;
  $('open').hidden = false;
  draw();
  if (made?.createTx) void run(read);
}
