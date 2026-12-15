export interface CodeFileSpec {
  id: string;
  filename: string;
  language: string;
  summary: string;
  content: string;
}

export const NODE_INTEGRATION_FILES: CodeFileSpec[] = [
  {
    id: 'sdk-esm',
    filename: 'nekpayment.js',
    language: 'javascript',
    summary: 'Zero-dependency Node.js (ESM) client for Pay-In, Pay-Out, MD5 signing, and webhook verification.',
    content: `import crypto from 'node:crypto';

const BASE_URL = process.env.NEKPAYMENT_BASE_URL || 'https://api.nekpayment.com';

/**
 * Formats a Date as "yyyy-MM-dd HH:mm:ss" (UTC+6 Bangladesh Standard Time by default).
 */
export function formatDate(date = new Date(), offsetMinutes = 360) {
  const shifted = new Date(date.getTime() + offsetMinutes * 60_000);
  const pad = (n) => String(n).padStart(2, '0');
  return [
    shifted.getUTCFullYear(),
    pad(shifted.getUTCMonth() + 1),
    pad(shifted.getUTCDate()),
  ].join('-') + ' ' + [
    pad(shifted.getUTCHours()),
    pad(shifted.getUTCMinutes()),
    pad(shifted.getUTCSeconds()),
  ].join(':');
}

/**
 * 1. Exclude sign, sign_type, signType, and empty/null/undefined values.
 * 2. Sort remaining keys in ascending ASCII order (do NOT use localeCompare).
 * 3. Join as k=v&k=v&key=SECRET (raw values, NOT URL-encoded).
 * 4. Compute lowercase MD5 hex digest (UTF-8).
 */
export function generateSign(params, secretKey) {
  const excluded = new Set(['sign', 'sign_type', 'signType']);
  const entries = Object.entries(params)
    .filter(([key, val]) => !excluded.has(key) && val !== undefined && val !== null && String(val) !== '')
    .map(([key, val]) => [key, String(val)])
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

  const queryString = entries.map(([k, v]) => \`\${k}=\${v}\`).join('&');
  const rawToSign = queryString ? \`\${queryString}&key=\${secretKey}\` : \`key=\${secretKey}\`;

  return crypto.createHash('md5').update(rawToSign, 'utf8').digest('hex').toLowerCase();
}

/**
 * Verifies a synchronous response or async webhook signature in constant time.
 */
export function verifySign(payload, secretKey) {
  const received = String(payload?.sign || '').trim().toLowerCase();
  if (!/^[a-f0-9]{32}$/.test(received)) {
    return false;
  }
  const expected = generateSign(payload, secretKey);
  return crypto.timingSafeEqual(Buffer.from(expected, 'utf8'), Buffer.from(received, 'utf8'));
}

/**
 * Pay-In (Collection) -> POST https://api.nekpayment.com/pay/web
 */
export async function createPayInOrder({
  mchOrderNo,
  tradeAmount,
  goodsName,
  payerName,
  notifyUrl,
  pageUrl,
  mchReturnMsg,
  payType = process.env.NEKPAYMENT_PAY_TYPE,
  mchId = process.env.NEKPAYMENT_MCH_ID,
  payInKey = process.env.NEKPAYMENT_PAYIN_KEY,
}) {
  if (!mchId || !payInKey || !payType) {
    throw new Error('Missing NEKPAYMENT_MCH_ID, NEKPAYMENT_PAY_TYPE, or NEKPAYMENT_PAYIN_KEY.');
  }

  const params = {
    version: '1.0',
    mch_id: mchId,
    notify_url: notifyUrl,
    mch_order_no: mchOrderNo,
    pay_type: String(payType),
    trade_amount: Number(tradeAmount).toFixed(2).replace(/\\.00$/, ''),
    order_date: formatDate(),
    goods_name: goodsName,
    payer_name: payerName,
  };

  // Optional fields: omit completely if empty (never send empty strings)
  if (pageUrl) params.page_url = pageUrl;
  if (mchReturnMsg) params.mch_return_msg = mchReturnMsg;

  const sign = generateSign(params, payInKey);
  const body = new URLSearchParams({
    ...params,
    sign_type: 'MD5',
    sign,
  });

  const res = await fetch(\`\${BASE_URL}/pay/web\`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=utf-8' },
    body: body.toString(),
    signal: AbortSignal.timeout(15_000),
  });

  const data = await res.json();
  if (data.respCode === 'SUCCESS' && data.sign && !verifySign(data, payInKey)) {
    throw new Error('Pay-In response signature verification failed.');
  }
  return data;
}

/**
 * Pay-Out (Transfer) -> POST https://api.nekpayment.com/pay/transfer
 * IMPORTANT: If sync response returns FAIL or times out, do NOT immediately mark
 * the payout as failed. Check merchant portal or wait for async webhook confirmation.
 */
export async function createPayOutTransfer({
  mchTransferId,
  transferAmount,
  bankCode,
  receiveName,
  receiveAccount,
  backUrl,
  mchId = process.env.NEKPAYMENT_MCH_ID,
  payOutKey = process.env.NEKPAYMENT_PAYOUT_KEY,
}) {
  if (!mchId || !payOutKey) {
    throw new Error('Missing NEKPAYMENT_MCH_ID or NEKPAYMENT_PAYOUT_KEY.');
  }
  if (!/^[1-9]\\d*$/.test(String(transferAmount))) {
    throw new Error('transferAmount must be a positive integer (no decimals).');
  }
  if (!/^[A-Za-z ]+$/.test(receiveName) || receiveName.replace(/\\s+/g, '').length <= 5) {
    throw new Error('receiveName must contain > 5 letters and no digits or symbols.');
  }
  if (!/^0\\d{10}$/.test(String(receiveAccount))) {
    throw new Error('receiveAccount must be an 11-digit phone number starting with 0.');
  }

  const params = {
    mch_id: mchId,
    mch_transferId: mchTransferId,
    transfer_amount: String(transferAmount),
    apply_date: formatDate(),
    bank_code: bankCode,
    receive_name: receiveName,
    receive_account: receiveAccount,
  };

  if (backUrl) params.back_url = backUrl;

  const sign = generateSign(params, payOutKey);
  const body = new URLSearchParams({
    ...params,
    sign_type: 'MD5',
    sign,
  });

  const res = await fetch(\`\${BASE_URL}/pay/transfer\`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=utf-8' },
    body: body.toString(),
    signal: AbortSignal.timeout(15_000),
  });

  const data = await res.json();
  if (data.respCode === 'SUCCESS' && data.sign && !verifySign(data, payOutKey)) {
    throw new Error('Pay-Out response signature verification failed.');
  }
  return data;
}
`,
  },
  {
    id: 'express-routes',
    filename: 'server.js',
    language: 'javascript',
    summary: 'Express server routes for Pay-In, Pay-Out, and form-urlencoded async callbacks returning "success".',
    content: `import 'dotenv/config';
import express from 'express';
import { createPayInOrder, createPayOutTransfer, verifySign } from './nekpayment.js';

const app = express();

// Required: NekPayment sends async webhooks as application/x-www-form-urlencoded
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

// Demo-only balances; persist orders/credits for callback matching and idempotency.
const demoBalances = new Map();
const demoOrders = new Map();
const creditedOrders = new Set();

// 1. Create a Pay-In checkout order
app.post('/api/payments/payin', async (req, res) => {
  try {
    const { mchOrderNo, amount, goodsName, payerName, pageUrl, mchReturnMsg, userId = 'demo-user' } = req.body;
    const result = await createPayInOrder({
      mchOrderNo,
      tradeAmount: amount,
      goodsName,
      payerName,
      notifyUrl: \`\${process.env.APP_URL}/webhooks/nekpayment/payin\`,
      pageUrl,
      mchReturnMsg,
    });

    if (result.respCode !== 'SUCCESS' || result.tradeResult !== '1') {
      return res.status(400).json({ ok: false, message: result.tradeMsg, data: result });
    }

    demoOrders.set(mchOrderNo, { userId, amount: Number(amount) });
    // Redirect customer to result.payInfo
    return res.json({
      ok: true,
      orderNo: result.orderNo,
      payInfo: result.payInfo,
      data: result,
    });
  } catch (err) {
    return res.status(502).json({ ok: false, error: err.message });
  }
});

// 2. Create a Pay-Out transfer
app.post('/api/payments/payout', async (req, res) => {
  try {
    const { mchTransferId, amount, bankCode, receiveName, receiveAccount } = req.body;
    const result = await createPayOutTransfer({
      mchTransferId,
      transferAmount: amount,
      bankCode,
      receiveName,
      receiveAccount,
      backUrl: \`\${process.env.APP_URL}/webhooks/nekpayment/payout\`,
    });

    // Note: respCode === 'FAIL' does not guarantee final failure.
    // Keep order in "pending" until async webhook or merchant portal confirms.
    return res.json({ ok: result.respCode === 'SUCCESS', data: result });
  } catch (err) {
    return res.status(502).json({ ok: false, error: err.message });
  }
});

// 3. Pay-In Async Webhook (notify_url)
// NekPayment retries up to 8 times until plain text "success" is returned.
app.post('/webhooks/nekpayment/payin', async (req, res) => {
  const payload = req.body;
  const payInKey = process.env.NEKPAYMENT_PAYIN_KEY;

  if (!verifySign(payload, payInKey)) {
    return res.status(400).type('text/plain').send('fail');
  }

  if (payload.tradeResult === '1') {
    const orderNo = String(payload.mchOrderNo || '');
    const order = demoOrders.get(orderNo);
    if (!order || Number(payload.amount ?? payload.oriAmount) !== order.amount) {
      return res.status(400).type('text/plain').send('fail');
    }
    if (!creditedOrders.has(orderNo)) {
      demoBalances.set(order.userId, (demoBalances.get(order.userId) || 0) + order.amount);
      creditedOrders.add(orderNo);
    }
  }

  // Must respond with exact literal "success"
  return res.status(200).type('text/plain').send('success');
});

// 4. Pay-Out Async Webhook (back_url)
// tradeResult: "0"=Applied, "1"=Success, "2"=Failed, "3"=Rejected, "4"=Processing
app.post('/webhooks/nekpayment/payout', async (req, res) => {
  const payload = req.body;
  const payOutKey = process.env.NEKPAYMENT_PAYOUT_KEY;

  if (!verifySign(payload, payOutKey)) {
    return res.status(400).type('text/plain').send('fail');
  }

  switch (payload.tradeResult) {
    case '1':
      // TODO: Mark transfer payload.merTransferId as COMPLETED
      console.log('Pay-Out succeeded:', payload.merTransferId, payload.tradeNo);
      break;
    case '2':
    case '3':
      // TODO: Mark transfer as FAILED / REJECTED and refund internal balance if applicable
      console.log('Pay-Out failed:', payload.merTransferId, payload.tradeResult);
      break;
    default:
      // "0" or "4" -> still pending/processing
      console.log('Pay-Out processing:', payload.merTransferId, payload.tradeResult);
  }

  return res.status(200).type('text/plain').send('success');
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(\`Server running on port \${PORT}\`));
`,
  },
  {
    id: 'sdk-cjs',
    filename: 'nekpayment.cjs',
    language: 'javascript',
    summary: 'CommonJS (require) version for legacy Node.js projects without "type": "module".',
    content: `const crypto = require('node:crypto');

const BASE_URL = process.env.NEKPAYMENT_BASE_URL || 'https://api.nekpayment.com';

function formatDate(date = new Date(), offsetMinutes = 360) {
  const shifted = new Date(date.getTime() + offsetMinutes * 60_000);
  const pad = (n) => String(n).padStart(2, '0');
  return [
    shifted.getUTCFullYear(),
    pad(shifted.getUTCMonth() + 1),
    pad(shifted.getUTCDate()),
  ].join('-') + ' ' + [
    pad(shifted.getUTCHours()),
    pad(shifted.getUTCMinutes()),
    pad(shifted.getUTCSeconds()),
  ].join(':');
}

function generateSign(params, secretKey) {
  const excluded = new Set(['sign', 'sign_type', 'signType']);
  const entries = Object.entries(params)
    .filter(([k, v]) => !excluded.has(k) && v !== undefined && v !== null && String(v) !== '')
    .map(([k, v]) => [k, String(v)])
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

  const query = entries.map(([k, v]) => \`\${k}=\${v}\`).join('&');
  const raw = query ? \`\${query}&key=\${secretKey}\` : \`key=\${secretKey}\`;
  return crypto.createHash('md5').update(raw, 'utf8').digest('hex').toLowerCase();
}

function verifySign(payload, secretKey) {
  const received = String(payload?.sign || '').trim().toLowerCase();
  if (!/^[a-f0-9]{32}$/.test(received)) return false;
  const expected = generateSign(payload, secretKey);
  return crypto.timingSafeEqual(Buffer.from(expected, 'utf8'), Buffer.from(received, 'utf8'));
}

async function postForm(path, params, secretKey) {
  const sign = generateSign(params, secretKey);
  const body = new URLSearchParams({ ...params, sign_type: 'MD5', sign });
  const res = await fetch(\`\${BASE_URL}\${path}\`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=utf-8' },
    body: body.toString(),
  });
  return res.json();
}

module.exports = { formatDate, generateSign, verifySign, postForm };
`,
  },
  {
    id: 'env-example',
    filename: '.env.example',
    language: 'dotenv',
    summary: 'Environment variables template prefilled with Bangladesh doc sandbox ID and channel code.',
    content: `PORT=3000
APP_URL=https://your-domain.com

NEKPAYMENT_BASE_URL=https://api.nekpayment.com
NEKPAYMENT_MCH_ID=999808888
NEKPAYMENT_PAY_TYPE=2220
NEKPAYMENT_PAYIN_KEY=your_payin_secret_key
NEKPAYMENT_PAYOUT_KEY=your_payout_secret_key
`,
  },
];

export interface DocTestPreset {
  id: string;
  label: string;
  description: string;
  expectedHash: string;
  params: Record<string, string>;
}

export const DOC_SIGNATURE_PRESETS: DocTestPreset[] = [
  {
    id: 'doc-sort',
    label: 'Doc Example 1 · General Sort Sign',
    description: 'Verifies ASCII sorting, space preservation in order_date, and MD5 digest.',
    expectedHash: '2b3cf11db77544411a96445844c5c841',
    params: {
      goods_name: 'test',
      mch_id: '977977001',
      mch_order_no: '2021-04-13 17:32:28',
      notify_url: 'http://www.baidu.com/notify_url.jsp',
      order_date: '2021-04-13 17:32:25',
      pay_type: '122',
      trade_amount: '100',
    },
  },
  {
    id: 'doc-payin-req',
    label: 'Doc Example 2 · Pay-In Request',
    description: 'Includes optional page_url and mch_return_msg while excluding sign_type and sign.',
    expectedHash: '3cf44d27eb41696938d80135ef6af98b',
    params: {
      goods_name: 'test',
      mch_id: '977977001',
      mch_order_no: 'WE123456789',
      mch_return_msg: 'test',
      notify_url: 'http://www.baidu.com',
      order_date: '2021-11-11 11:11:11',
      page_url: 'https://wwww.baidu.com',
      pay_type: '122',
      trade_amount: '100',
      version: '1.0',
    },
  },
  {
    id: 'doc-payin-cb',
    label: 'Doc Example 3 · Pay-In Async Webhook',
    description: 'Verifies camelCase webhook payload fields with signType excluded.',
    expectedHash: 'da4e275be34024dfe817268c5be6c70b',
    params: {
      tradeResult: '1',
      oriAmount: '100.00',
      amount: '100.00',
      mchId: '977977001',
      orderNo: '300001033',
      mchOrderNo: 'WE123456789',
      merRetMsg: 'test',
      orderDate: '2021-11-11 11:11:11',
    },
  },
  {
    id: 'doc-payout-cb',
    label: 'Doc Example 4 · Pay-Out Async Webhook',
    description: 'Verifies merNo, merTransferId, tradeNo, and tradeResult callback signature.',
    expectedHash: '70c7b490bd9cfb291316a45c2d2a4e58',
    params: {
      tradeResult: '1',
      merTransferId: 'WE123456789',
      merNo: '977977001',
      tradeNo: '88888888',
      transferAmount: '100.00',
      applyDate: '2021-11-11 11:11:11',
      version: '1.0',
      respCode: 'SUCCESS',
    },
  },
];

export const PAYOUT_RESULT_CODES = [
  { code: '0', label: 'Applied', detail: 'Transfer application accepted by gateway' },
  { code: '1', label: 'Success', detail: 'Funds transferred to recipient account' },
  { code: '2', label: 'Failed', detail: 'Transfer failed; wait for final callback or verify portal' },
  { code: '3', label: 'Rejected', detail: 'Rejected by gateway or downstream bank validation' },
  { code: '4', label: 'Processing', detail: 'Disbursement in progress; await async callback' },
];
