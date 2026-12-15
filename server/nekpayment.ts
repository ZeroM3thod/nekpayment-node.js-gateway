import crypto from 'node:crypto';

export const DEFAULT_NEKPAYMENT_BASE_URL = 'https://api.nekpayment.com';

export const PAYOUT_STATUS_MAP: Record<string, string> = {
  '0': 'Applied (Pending)',
  '1': 'Transfer Success',
  '2': 'Transfer Failed',
  '3': 'Transfer Rejected',
  '4': 'Transfer Processing',
};

export interface PayInRequestInput {
  mchId: string;
  payInKey: string;
  payType: string;
  mchOrderNo: string;
  tradeAmount: string;
  goodsName: string;
  payerName: string;
  notifyUrl: string;
  pageUrl?: string;
  mchReturnMsg?: string;
  orderDate?: string;
}

export interface PayOutRequestInput {
  mchId: string;
  payOutKey: string;
  mchTransferId: string;
  transferAmount: string;
  bankCode: string;
  receiveName: string;
  receiveAccount: string;
  backUrl?: string;
  applyDate?: string;
}

export interface SignatureResult {
  canonicalString: string;
  maskedCanonicalString: string;
  sign: string;
  sortedKeys: string[];
}

/**
 * Formats a Date as `yyyy-MM-dd HH:mm:ss` (Bangladesh Standard Time UTC+6 by default,
 * or UTC offset in minutes).
 */
export function formatGatewayTimestamp(date = new Date(), offsetMinutes = 360): string {
  const shifted = new Date(date.getTime() + offsetMinutes * 60_000);
  const pad = (n: number) => String(n).padStart(2, '0');
  const yyyy = shifted.getUTCFullYear();
  const mm = pad(shifted.getUTCMonth() + 1);
  const dd = pad(shifted.getUTCDate());
  const hh = pad(shifted.getUTCHours());
  const mi = pad(shifted.getUTCMinutes());
  const ss = pad(shifted.getUTCSeconds());
  return `${yyyy}-${mm}-${dd} ${hh}:${mi}:${ss}`;
}

/**
 * Validates that a callback/redirect URL uses http: or https: only.
 */
export function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Resolves and validates the NekPayment API base URL against the official host.
 */
export function resolveBaseUrl(overrideUrl?: string): string {
  const candidate = (overrideUrl || DEFAULT_NEKPAYMENT_BASE_URL).trim().replace(/\/+$/, '');
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:') {
      return DEFAULT_NEKPAYMENT_BASE_URL;
    }
    if (parsed.hostname !== 'api.nekpayment.com') {
      return DEFAULT_NEKPAYMENT_BASE_URL;
    }
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return DEFAULT_NEKPAYMENT_BASE_URL;
  }
}

/**
 * Removes empty parameters and signature metadata, sorts remaining keys in strict
 * ascending ASCII order, builds `k=v&...&key=SECRET`, and computes lowercase MD5.
 */
export function generateSignature(
  params: Record<string, string | number | undefined | null>,
  secretKey: string,
): SignatureResult {
  const excluded = new Set(['sign', 'sign_type', 'signType']);
  const filteredEntries: Array<[string, string]> = [];

  for (const [key, rawValue] of Object.entries(params)) {
    if (excluded.has(key)) continue;
    if (rawValue === undefined || rawValue === null) continue;
    const strValue = String(rawValue);
    if (strValue === '') continue;
    filteredEntries.push([key, strValue]);
  }

  // Strict ASCII code-point order (never localeCompare)
  filteredEntries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

  const baseQuery = filteredEntries.map(([k, v]) => `${k}=${v}`).join('&');
  const canonicalString = baseQuery ? `${baseQuery}&key=${secretKey}` : `key=${secretKey}`;
  const maskedKey = secretKey.length > 6
    ? `${'*'.repeat(Math.max(4, secretKey.length - 4))}${secretKey.slice(-4)}`
    : '****';
  const maskedCanonicalString = baseQuery ? `${baseQuery}&key=${maskedKey}` : `key=${maskedKey}`;

  const sign = crypto.createHash('md5').update(canonicalString, 'utf8').digest('hex').toLowerCase();

  return {
    canonicalString,
    maskedCanonicalString,
    sign,
    sortedKeys: filteredEntries.map(([k]) => k),
  };
}

/**
 * Verifies an inbound NekPayment synchronous response or async webhook signature
 * using constant-time buffer comparison.
 */
export function verifySignature(
  payload: Record<string, string | number | undefined | null>,
  secretKey: string,
): { valid: boolean; expectedSign: string; receivedSign: string; maskedCanonicalString: string } {
  const receivedSign = String(payload.sign ?? '').trim().toLowerCase();
  const { sign: expectedSign, maskedCanonicalString } = generateSignature(payload, secretKey);

  if (!/^[a-f0-9]{32}$/.test(receivedSign)) {
    return { valid: false, expectedSign, receivedSign, maskedCanonicalString };
  }

  const expectedBuf = Buffer.from(expectedSign, 'utf8');
  const receivedBuf = Buffer.from(receivedSign, 'utf8');
  const valid = expectedBuf.length === receivedBuf.length && crypto.timingSafeEqual(expectedBuf, receivedBuf);

  return { valid, expectedSign, receivedSign, maskedCanonicalString };
}

export function validatePayInInput(input: PayInRequestInput): string | null {
  if (!input.mchId.trim()) return 'Merchant ID (mch_id) is required.';
  if (!input.payInKey.trim()) return 'Pay-In Secret Key is required.';
  if (!input.payType.trim()) return 'Channel Code (pay_type) is required.';
  if (!input.mchOrderNo.trim()) return 'Merchant Order No (mch_order_no) is required.';
  if (!/^\d+(\.\d{1,2})?$/.test(input.tradeAmount.trim()) || Number(input.tradeAmount) <= 0) {
    return 'Trade Amount (trade_amount) must be a positive number with at most 2 decimal places.';
  }
  if (!input.goodsName.trim()) return 'Goods Name (goods_name) is required.';
  if (Buffer.byteLength(input.goodsName.trim(), 'utf8') > 50) {
    return 'Goods Name (goods_name) must not exceed 50 bytes.';
  }
  if (!input.payerName.trim()) return 'Payer Name (payer_name) is required.';
  if (!isSafeHttpUrl(input.notifyUrl.trim())) {
    return 'Notify URL (notify_url) must be a valid http:// or https:// URL.';
  }
  if (Buffer.byteLength(input.notifyUrl.trim(), 'utf8') > 200) {
    return 'Notify URL (notify_url) must not exceed 200 bytes.';
  }
  if (input.pageUrl && input.pageUrl.trim()) {
    if (!isSafeHttpUrl(input.pageUrl.trim())) {
      return 'Page URL (page_url) must be a valid http:// or https:// URL.';
    }
    if (Buffer.byteLength(input.pageUrl.trim(), 'utf8') > 200) {
      return 'Page URL (page_url) must not exceed 200 bytes.';
    }
  }
  if (input.mchReturnMsg && Buffer.byteLength(input.mchReturnMsg.trim(), 'utf8') > 200) {
    return 'Return Message (mch_return_msg) must not exceed 200 bytes.';
  }
  return null;
}

export function validatePayOutInput(input: PayOutRequestInput): string | null {
  if (!input.mchId.trim()) return 'Merchant ID (mch_id) is required.';
  if (!input.payOutKey.trim()) return 'Pay-Out Secret Key is required.';
  if (!input.mchTransferId.trim()) return 'Merchant Transfer ID (mch_transferId) is required.';
  if (!/^[1-9]\d*$/.test(input.transferAmount.trim())) {
    return 'Transfer Amount (transfer_amount) must be a positive integer without decimals.';
  }
  if (!input.bankCode.trim()) return 'Bank Code (bank_code) is required.';
  const cleanName = input.receiveName.trim();
  if (!/^[A-Za-z ]+$/.test(cleanName) || cleanName.replace(/\s+/g, '').length <= 5) {
    return 'Receive Name (receive_name) must contain more than 5 English letters and no digits or symbols.';
  }
  if (!/^0\d{10}$/.test(input.receiveAccount.trim())) {
    return 'Receive Account (receive_account) must be an 11-digit phone number starting with 0.';
  }
  if (input.backUrl && input.backUrl.trim() && !isSafeHttpUrl(input.backUrl.trim())) {
    return 'Callback URL (back_url) must be a valid http:// or https:// URL.';
  }
  return null;
}

/**
 * Builds the signed form payload and submits a Pay-In (Collection) order to NekPayment.
 */
export async function createPayInOrder(input: PayInRequestInput, baseUrlOverride?: string) {
  const orderDate = input.orderDate?.trim() || formatGatewayTimestamp();

  const unsignedParams: Record<string, string> = {
    version: '1.0',
    mch_id: input.mchId.trim(),
    notify_url: input.notifyUrl.trim(),
    mch_order_no: input.mchOrderNo.trim(),
    pay_type: input.payType.trim(),
    trade_amount: input.tradeAmount.trim(),
    order_date: orderDate,
    goods_name: input.goodsName.trim(),
    payer_name: input.payerName.trim(),
  };

  if (input.pageUrl?.trim()) {
    unsignedParams.page_url = input.pageUrl.trim();
  }
  if (input.mchReturnMsg?.trim()) {
    unsignedParams.mch_return_msg = input.mchReturnMsg.trim();
  }

  const signature = generateSignature(unsignedParams, input.payInKey.trim());

  const formBody = new URLSearchParams({
    ...unsignedParams,
    sign_type: 'MD5',
    sign: signature.sign,
  });

  const baseUrl = resolveBaseUrl(baseUrlOverride);
  const endpoint = `${baseUrl}/pay/web`;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded; charset=utf-8',
    },
    body: formBody.toString(),
    signal: AbortSignal.timeout(15_000),
  });

  const rawText = await response.text();
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    throw new Error(`Upstream returned non-JSON response (HTTP ${response.status}): ${rawText.slice(0, 200)}`);
  }

  let responseSignatureValid: boolean | null = null;
  if (data.respCode === 'SUCCESS' && typeof data.sign === 'string') {
    const check = verifySignature(data as Record<string, string>, input.payInKey.trim());
    responseSignatureValid = check.valid;
  }

  // Sanitize payInfo redirect URL before returning to client
  const safePayInfo =
    typeof data.payInfo === 'string' && isSafeHttpUrl(data.payInfo) ? data.payInfo : null;

  const responseData: Record<string, unknown> = {
    ...data,
    payInfo: safePayInfo ?? (data.payInfo ? '[blocked non-http URL]' : undefined),
  };

  return {
    endpoint,
    requestPayload: {
      ...unsignedParams,
      sign_type: 'MD5',
      sign: signature.sign,
    },
    maskedCanonicalString: signature.maskedCanonicalString,
    responseStatus: response.status,
    responseData,
    responseSignatureValid,
  };
}

/**
 * Builds the signed form payload and submits a Pay-Out (Transfer) request to NekPayment.
 */
export async function createPayOutTransfer(input: PayOutRequestInput, baseUrlOverride?: string) {
  const applyDate = input.applyDate?.trim() || formatGatewayTimestamp();

  const unsignedParams: Record<string, string> = {
    mch_id: input.mchId.trim(),
    mch_transferId: input.mchTransferId.trim(),
    transfer_amount: input.transferAmount.trim(),
    apply_date: applyDate,
    bank_code: input.bankCode.trim(),
    receive_name: input.receiveName.trim(),
    receive_account: input.receiveAccount.trim(),
  };

  if (input.backUrl?.trim()) {
    unsignedParams.back_url = input.backUrl.trim();
  }

  const signature = generateSignature(unsignedParams, input.payOutKey.trim());

  const formBody = new URLSearchParams({
    ...unsignedParams,
    sign_type: 'MD5',
    sign: signature.sign,
  });

  const baseUrl = resolveBaseUrl(baseUrlOverride);
  const endpoint = `${baseUrl}/pay/transfer`;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded; charset=utf-8',
    },
    body: formBody.toString(),
    signal: AbortSignal.timeout(15_000),
  });

  const rawText = await response.text();
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    throw new Error(`Upstream returned non-JSON response (HTTP ${response.status}): ${rawText.slice(0, 200)}`);
  }

  let responseSignatureValid: boolean | null = null;
  if (data.respCode === 'SUCCESS' && typeof data.sign === 'string') {
    const check = verifySignature(data as Record<string, string>, input.payOutKey.trim());
    responseSignatureValid = check.valid;
  }

  return {
    endpoint,
    requestPayload: {
      ...unsignedParams,
      sign_type: 'MD5',
      sign: signature.sign,
    },
    maskedCanonicalString: signature.maskedCanonicalString,
    responseStatus: response.status,
    responseData: data,
    responseSignatureValid,
  };
}
