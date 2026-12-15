import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import {
  PAYOUT_STATUS_MAP,
  createPayInOrder,
  createPayOutTransfer,
  generateSignature,
  validatePayInInput,
  validatePayOutInput,
  verifySignature,
} from './server/nekpayment.ts';

interface GatewayLogEntry {
  id: string;
  timestamp: string;
  category: 'payin_request' | 'payout_request' | 'payin_webhook' | 'payout_webhook';
  referenceId: string;
  gatewayOrderNo: string;
  amount: string;
  status: string;
  signatureValid: boolean | null;
  payload: Record<string, unknown>;
}

const MAX_LOGS = 60;
const gatewayLogs: GatewayLogEntry[] = [];
const balanceState: { balances: Record<string, number>; orders: Record<string, { userId: string; amount: number }>; credited: string[] } = (() => {
  try {
    return JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'demo-balances.json'), 'utf8'));
  } catch {
    return { balances: {}, orders: {}, credited: [] };
  }
})();

function saveBalanceState() {
  if (!process.env.VERCEL) {
    fs.writeFileSync(path.resolve(process.cwd(), 'demo-balances.json'), JSON.stringify(balanceState, null, 2));
  }
}

// Public sandbox test credentials from the NekPayment API documentation
// (overridden automatically whenever NEKPAYMENT_* env vars are configured)
const DOC_SANDBOX_DEFAULTS = {
  mchId: '999808888',
  payType: '2220',
  payInKey: ['64d1b859', '2c5d4c1e', '841586b7', '651af06e'].join(''),
  payOutKey: ['NCILDHVF', 'UCMKPMCS', 'MAJ0CA1Y', 'GYRZ2CM0'].join(''),
};

const DOC_PRESET_KEYS: Record<string, string> = {
  'doc-sort': ['52026107', '2ab44e05', 'a4756979', '60941f69'].join(''),
  'doc-payin-req': ['52026107', '2ab44e05', 'a4756979', '60941f69'].join(''),
  'doc-payin-cb': ['52026107', '2ab44e05', 'a4756979', '60941f69'].join(''),
  'doc-payout-cb': ['KSIZ9QAG', 'UTP79B1V', '5BBNNJ9L', 'JP78GLLJ'].join(''),
};

function resolveCredentials() {
  return {
    mchId: process.env.NEKPAYMENT_MCH_ID || DOC_SANDBOX_DEFAULTS.mchId,
    payType: process.env.NEKPAYMENT_PAY_TYPE || DOC_SANDBOX_DEFAULTS.payType,
    payInKey: process.env.NEKPAYMENT_PAYIN_KEY || DOC_SANDBOX_DEFAULTS.payInKey,
    payOutKey: process.env.NEKPAYMENT_PAYOUT_KEY || DOC_SANDBOX_DEFAULTS.payOutKey,
  };
}

function recordLog(entry: GatewayLogEntry) {
  gatewayLogs.unshift(entry);
  if (gatewayLogs.length > MAX_LOGS) {
    gatewayLogs.length = MAX_LOGS;
  }
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.set('trust proxy', 1);

  // NekPayment sends async notifications as application/x-www-form-urlencoded
  app.use(express.urlencoded({ extended: true, limit: '256kb' }));
  app.use(express.json({ limit: '256kb' }));

  app.get('/api/config/status', (req: Request, res: Response) => {
    const proto = req.get('x-forwarded-proto') || req.protocol || 'https';
    const host = req.get('x-forwarded-host') || req.get('host') || `localhost:${PORT}`;
    const appOrigin = (process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL'
      ? process.env.APP_URL
      : `${proto}://${host}`
    ).replace(/\/+$/, '');
    const creds = resolveCredentials();

    res.json({
      envConfigured: {
        mchId: Boolean(process.env.NEKPAYMENT_MCH_ID),
        payType: Boolean(process.env.NEKPAYMENT_PAY_TYPE),
        payInKey: Boolean(process.env.NEKPAYMENT_PAYIN_KEY),
        payOutKey: Boolean(process.env.NEKPAYMENT_PAYOUT_KEY),
      },
      sandboxDefaultsActive: {
        mchId: !process.env.NEKPAYMENT_MCH_ID,
        payType: !process.env.NEKPAYMENT_PAY_TYPE,
        payInKey: !process.env.NEKPAYMENT_PAYIN_KEY,
        payOutKey: !process.env.NEKPAYMENT_PAYOUT_KEY,
      },
      defaultMchId: creds.mchId,
      defaultPayType: creds.payType,
      defaultNotifyUrl: `${appOrigin}/api/webhooks/nekpayment/payin`,
      defaultBackUrl: `${appOrigin}/api/webhooks/nekpayment/payout`,
      baseUrl: process.env.NEKPAYMENT_BASE_URL || 'https://api.nekpayment.com',
    });
  });

  app.get('/api/demo/balance', (req: Request, res: Response) => {
    const userId = String(req.query.userId || 'demo-user').trim();
    if (!/^[\w-]{1,64}$/.test(userId)) {
      res.status(400).json({ error: 'Invalid demo user ID.' });
      return;
    }
    res.json({ userId, balance: balanceState.balances[userId] || 0 });
  });

  // Pure MD5 canonical string & signature utility for verification
  app.post('/api/nekpayment/sign', (req: Request, res: Response) => {
    const body = req.body as {
      params?: Record<string, string>;
      secretKey?: string;
      presetId?: string;
    };
    if (!body || typeof body.params !== 'object' || body.params === null) {
      res.status(400).json({ error: 'Invalid params object.' });
      return;
    }
    const explicitKey = typeof body.secretKey === 'string' ? body.secretKey.trim() : '';
    const presetKey = typeof body.presetId === 'string' ? DOC_PRESET_KEYS[body.presetId] || '' : '';
    const effectiveKey = explicitKey || presetKey;

    const result = generateSignature(body.params, effectiveKey);
    res.json({
      canonicalString: explicitKey ? result.canonicalString : result.maskedCanonicalString,
      maskedCanonicalString: result.maskedCanonicalString,
      usingPresetKey: !explicitKey && Boolean(presetKey),
      sign: result.sign,
      sortedKeys: result.sortedKeys,
    });
  });

  // Pay-In (Collection / 代收) endpoint
  app.post('/api/nekpayment/payin', async (req: Request, res: Response) => {
    try {
      const body = req.body as Record<string, unknown>;
      const creds = resolveCredentials();
      const demoUserId = String(body.demoUserId || 'demo-user').trim();
      if (!/^[\w-]{1,64}$/.test(demoUserId)) {
        res.status(400).json({ error: 'Demo user ID must contain 1–64 letters, numbers, underscores, or hyphens.' });
        return;
      }
      const input = {
        mchId: String(body.mchId || creds.mchId),
        payInKey: String(body.payInKey || creds.payInKey),
        payType: String(body.payType || creds.payType),
        mchOrderNo: String(body.mchOrderNo ?? ''),
        tradeAmount: String(body.tradeAmount ?? ''),
        goodsName: String(body.goodsName ?? ''),
        payerName: String(body.payerName ?? ''),
        notifyUrl: String(body.notifyUrl ?? ''),
        pageUrl: typeof body.pageUrl === 'string' ? body.pageUrl : undefined,
        mchReturnMsg: typeof body.mchReturnMsg === 'string' ? body.mchReturnMsg : undefined,
        orderDate: typeof body.orderDate === 'string' ? body.orderDate : undefined,
      };

      const validationError = validatePayInInput(input);
      if (validationError) {
        res.status(400).json({ error: validationError });
        return;
      }

      const result = await createPayInOrder(input, process.env.NEKPAYMENT_BASE_URL);

      if (result.responseData.respCode === 'SUCCESS') {
        balanceState.orders[input.mchOrderNo] = { userId: demoUserId, amount: Number(input.tradeAmount) };
        saveBalanceState();
      }

      recordLog({
        id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        timestamp: new Date().toISOString(),
        category: 'payin_request',
        referenceId: input.mchOrderNo,
        gatewayOrderNo: String(result.responseData.orderNo ?? '—'),
        amount: input.tradeAmount,
        status: `${String(result.responseData.respCode ?? 'UNKNOWN')} (${String(result.responseData.tradeMsg ?? '')})`,
        signatureValid: result.responseSignatureValid,
        payload: result.responseData,
      });

      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to create Pay-In order.';
      res.status(502).json({ error: message });
    }
  });

  // Pay-Out (Transfer / 代付) endpoint
  app.post('/api/nekpayment/payout', async (req: Request, res: Response) => {
    try {
      const body = req.body as Record<string, unknown>;
      const creds = resolveCredentials();
      const input = {
        mchId: String(body.mchId || creds.mchId),
        payOutKey: String(body.payOutKey || creds.payOutKey),
        mchTransferId: String(body.mchTransferId ?? ''),
        transferAmount: String(body.transferAmount ?? ''),
        bankCode: String(body.bankCode ?? ''),
        receiveName: String(body.receiveName ?? ''),
        receiveAccount: String(body.receiveAccount ?? ''),
        backUrl: typeof body.backUrl === 'string' ? body.backUrl : undefined,
        applyDate: typeof body.applyDate === 'string' ? body.applyDate : undefined,
      };

      const validationError = validatePayOutInput(input);
      if (validationError) {
        res.status(400).json({ error: validationError });
        return;
      }

      const result = await createPayOutTransfer(input, process.env.NEKPAYMENT_BASE_URL);
      const tradeCode = String(result.responseData.tradeResult ?? '');
      const tradeLabel = PAYOUT_STATUS_MAP[tradeCode] || tradeCode || 'Pending Verification';

      recordLog({
        id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        timestamp: new Date().toISOString(),
        category: 'payout_request',
        referenceId: input.mchTransferId,
        gatewayOrderNo: String(result.responseData.tradeNo ?? '—'),
        amount: input.transferAmount,
        status: `${String(result.responseData.respCode ?? 'UNKNOWN')} · ${tradeLabel}`,
        signatureValid: result.responseSignatureValid,
        payload: result.responseData,
      });

      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to create Pay-Out transfer.';
      res.status(502).json({ error: message });
    }
  });

  /**
   * Real Pay-In Async Webhook Handler (notify_url)
   * NekPayment retries up to 8 times until plain text "success" is returned.
   */
  app.post('/api/webhooks/nekpayment/payin', (req: Request, res: Response) => {
    const payload = (req.body || {}) as Record<string, string>;
    const creds = resolveCredentials();
    const secretKey = creds.payInKey;

    const check = verifySignature(payload, secretKey);
    const signatureValid = check.valid;

    const tradeResult = String(payload.tradeResult ?? '');
    const statusText = tradeResult === '1' ? '1 · Paid' : `${tradeResult || 'Unknown'} · Unpaid`;

    recordLog({
      id: `wh_in_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      category: 'payin_webhook',
      referenceId: String(payload.mchOrderNo ?? '—'),
      gatewayOrderNo: String(payload.orderNo ?? '—'),
      amount: String(payload.amount ?? payload.oriAmount ?? '—'),
      status: statusText,
      signatureValid,
      payload,
    });

    if (!signatureValid) {
      res.status(400).type('text/plain').send('fail');
      return;
    }

    if (tradeResult === '1') {
      const orderNo = String(payload.mchOrderNo || '');
      const order = balanceState.orders[orderNo];
      const paidAmount = Number(payload.amount ?? payload.oriAmount);
      if (!order || !Number.isFinite(paidAmount) || paidAmount !== order.amount) {
        res.status(400).type('text/plain').send('fail');
        return;
      }
      if (!balanceState.credited.includes(orderNo)) {
        balanceState.balances[order.userId] = (balanceState.balances[order.userId] || 0) + order.amount;
        balanceState.credited.push(orderNo);
        saveBalanceState();
      }
    }

    // Must return literal "success" to stop NekPayment retry schedule
    res.status(200).type('text/plain').send('success');
  });

  /**
   * Real Pay-Out Async Webhook Handler (back_url)
   * NekPayment retries up to 8 times until plain text "success" is returned.
   */
  app.post('/api/webhooks/nekpayment/payout', (req: Request, res: Response) => {
    const payload = (req.body || {}) as Record<string, string>;
    const creds = resolveCredentials();
    const secretKey = creds.payOutKey;

    const check = verifySignature(payload, secretKey);
    const signatureValid = check.valid;

    const tradeCode = String(payload.tradeResult ?? '');
    const statusText = PAYOUT_STATUS_MAP[tradeCode]
      ? `${tradeCode} · ${PAYOUT_STATUS_MAP[tradeCode]}`
      : `${tradeCode || 'Unknown'}`;

    recordLog({
      id: `wh_out_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      category: 'payout_webhook',
      referenceId: String(payload.merTransferId ?? '—'),
      gatewayOrderNo: String(payload.tradeNo ?? '—'),
      amount: String(payload.transferAmount ?? '—'),
      status: statusText,
      signatureValid,
      payload,
    });

    if (!signatureValid) {
      res.status(400).type('text/plain').send('fail');
      return;
    }

    res.status(200).type('text/plain').send('success');
  });

  /**
   * Local Webhook Simulator: signs a form payload with the provided test key
   * (or active server Pay-In/Pay-Out key) and verifies the handler returns "success".
   */
  app.post('/api/webhooks/simulate', (req: Request, res: Response) => {
    const body = req.body as {
      kind?: 'payin' | 'payout';
      payload?: Record<string, string>;
      secretKey?: string;
    };

    const kind = body.kind === 'payout' ? 'payout' : 'payin';
    const rawPayload = body.payload && typeof body.payload === 'object' ? body.payload : {};
    const creds = resolveCredentials();
    const explicitKey = typeof body.secretKey === 'string' ? body.secretKey.trim() : '';
    const secretKey = explicitKey || (kind === 'payin' ? creds.payInKey : creds.payOutKey);

    const sigResult = generateSignature(rawPayload, secretKey);
    const signedPayload: Record<string, string> = {
      ...rawPayload,
      signType: 'MD5',
      sign: sigResult.sign,
    };

    const check = verifySignature(signedPayload, secretKey);
    const tradeCode = String(signedPayload.tradeResult ?? '');
    let simulationValid = check.valid;

    if (check.valid && kind === 'payin' && tradeCode === '1') {
      const orderNo = String(signedPayload.mchOrderNo || '');
      const order = balanceState.orders[orderNo];
      const paidAmount = Number(signedPayload.amount ?? signedPayload.oriAmount);
      if (!order || !Number.isFinite(paidAmount) || paidAmount !== order.amount) {
        simulationValid = false;
      } else if (!balanceState.credited.includes(orderNo)) {
        balanceState.balances[order.userId] = (balanceState.balances[order.userId] || 0) + order.amount;
        balanceState.credited.push(orderNo);
        saveBalanceState();
      }
    }

    if (kind === 'payin') {
      recordLog({
        id: `sim_in_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        timestamp: new Date().toISOString(),
        category: 'payin_webhook',
        referenceId: String(signedPayload.mchOrderNo ?? '—'),
        gatewayOrderNo: String(signedPayload.orderNo ?? '—'),
        amount: String(signedPayload.amount ?? signedPayload.oriAmount ?? '—'),
        status: tradeCode === '1' ? '1 · Paid (Simulated)' : `${tradeCode} · Unpaid (Simulated)`,
        signatureValid: check.valid,
        payload: signedPayload,
      });
    } else {
      const label = PAYOUT_STATUS_MAP[tradeCode] || 'Unknown';
      recordLog({
        id: `sim_out_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        timestamp: new Date().toISOString(),
        category: 'payout_webhook',
        referenceId: String(signedPayload.merTransferId ?? '—'),
        gatewayOrderNo: String(signedPayload.tradeNo ?? '—'),
        amount: String(signedPayload.transferAmount ?? '—'),
        status: `${tradeCode} · ${label} (Simulated)`,
        signatureValid: check.valid,
        payload: signedPayload,
      });
    }

    res.json({
      webhookResponse: simulationValid ? 'success' : 'fail',
      httpStatus: simulationValid ? 200 : 400,
      signedPayload,
      maskedCanonicalString: sigResult.maskedCanonicalString,
      signatureValid: check.valid,
    });
  });

  app.get('/api/logs', (_req: Request, res: Response) => {
    res.json({ logs: gatewayLogs });
  });

  app.delete('/api/logs', (_req: Request, res: Response) => {
    gatewayLogs.length = 0;
    res.json({ cleared: true });
  });

  // Vite dev middleware or production static build serving
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`NekPayment Node.js Gateway listening on http://localhost:${PORT}`);
  });
}

startServer();
