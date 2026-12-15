import { AlertCircle, ArrowUpRight, CheckCircle2, RefreshCw, Send } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';

interface ConfigStatus {
  envConfigured: {
    mchId: boolean;
    payType: boolean;
    payInKey: boolean;
    payOutKey: boolean;
  };
  sandboxDefaultsActive?: {
    mchId: boolean;
    payType: boolean;
    payInKey: boolean;
    payOutKey: boolean;
  };
  defaultMchId?: string;
  defaultPayType?: string;
  defaultNotifyUrl: string;
  defaultBackUrl: string;
  baseUrl: string;
}

interface GatewayResponse {
  endpoint: string;
  requestPayload: Record<string, string>;
  maskedCanonicalString: string;
  responseStatus: number;
  responseData: Record<string, unknown>;
  responseSignatureValid: boolean | null;
}

function makeOrderRef(prefix: string) {
  const ts = Date.now().toString().slice(-8);
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `${prefix}${ts}${rand}`;
}

export function SandboxTesterView({
  configStatus,
  onTransactionRecorded,
}: {
  configStatus: ConfigStatus | null;
  onTransactionRecorded: () => void;
}) {
  const [mode, setMode] = useState<'payin' | 'payout'>('payin');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<GatewayResponse | null>(null);
  const [balance, setBalance] = useState(0);

  // Pay-In State
  const [payInForm, setPayInForm] = useState({
    mchId: '999808888',
    payInKey: '',
    payType: '2220',
    mchOrderNo: makeOrderRef('PI'),
    tradeAmount: '100',
    goodsName: 'Digital Order',
    payerName: 'Rahim Uddin',
    notifyUrl: '',
    pageUrl: '',
    mchReturnMsg: '',
  });

  // Pay-Out State
  const [payOutForm, setPayOutForm] = useState({
    mchId: '999808888',
    payOutKey: '',
    mchTransferId: makeOrderRef('PO'),
    transferAmount: '100',
    bankCode: 'IDPT0001',
    receiveName: 'Karim Rahman',
    receiveAccount: '01712345678',
    backUrl: '',
  });

  useEffect(() => {
    const refreshBalance = () => fetch('/api/demo/balance?userId=demo-user')
      .then((res) => res.json())
      .then((data: { balance: number }) => setBalance(data.balance))
      .catch(() => {});
    refreshBalance();
    const interval = window.setInterval(refreshBalance, 3000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!configStatus) return;
    setPayInForm((prev) => ({
      ...prev,
      mchId: configStatus.defaultMchId || prev.mchId,
      payType: configStatus.defaultPayType || prev.payType,
      notifyUrl: prev.notifyUrl || configStatus.defaultNotifyUrl,
    }));
    setPayOutForm((prev) => ({
      ...prev,
      mchId: configStatus.defaultMchId || prev.mchId,
      backUrl: prev.backUrl || configStatus.defaultBackUrl,
    }));
  }, [configStatus]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setResult(null);

    try {
      const url = mode === 'payin' ? '/api/nekpayment/payin' : '/api/nekpayment/payout';
      const body = mode === 'payin' ? payInForm : payOutForm;

      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = (await res.json()) as GatewayResponse & { error?: string };
      if (!res.ok) {
        setError(json.error || `Request failed with HTTP ${res.status}`);
      } else {
        setResult(json);
        onTransactionRecorded();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Network error communicating with backend.');
    } finally {
      setSubmitting(false);
    }
  }

  const safePayInfoUrl =
    result &&
    typeof result.responseData.payInfo === 'string' &&
    /^https?:\/\//i.test(result.responseData.payInfo)
      ? result.responseData.payInfo
      : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Pay-In & Pay-Out API Tester
          </h1>
          <p className="mt-1 text-sm text-slate-600 max-w-2xl">
            Dispatches signed <code className="font-mono text-slate-800">application/x-www-form-urlencoded</code> requests from your Express server to <code className="font-mono text-slate-800">{configStatus?.baseUrl || 'https://api.nekpayment.com'}</code> using Bangladesh doc test merchant <code className="font-mono text-slate-800">{configStatus?.defaultMchId || '999808888'}</code>.
          </p>
        </div>

        <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100 p-1 shrink-0">
          <button
            type="button"
            onClick={() => {
              setMode('payin');
              setError(null);
              setResult(null);
            }}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              mode === 'payin'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Pay-In (Collection)
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('payout');
              setError(null);
              setResult(null);
            }}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              mode === 'payout'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Pay-Out (Transfer)
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-5 py-3 text-sm text-emerald-900">
        Demo balance <strong className="ml-2 font-mono">{balance.toFixed(2)}</strong>
        <span className="ml-2 text-xs text-emerald-700">Credits only after verified successful Pay-In callback.</span>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Form Column */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-5 space-y-5"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                {mode === 'payin' ? 'POST /pay/web Parameters' : 'POST /pay/transfer Parameters'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Doc test keys are active on the server. Enter a custom key only if testing your live merchant account.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                if (mode === 'payin') {
                  setPayInForm((p) => ({ ...p, mchOrderNo: makeOrderRef('PI') }));
                } else {
                  setPayOutForm((p) => ({ ...p, mchTransferId: makeOrderRef('PO') }));
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw className="h-3 w-3" aria-hidden="true" />
              <span>New Order ID</span>
            </button>
          </div>

          {mode === 'payin' ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field
                label="mch_id"
                hint={configStatus?.envConfigured.mchId ? 'Env configured' : 'Doc test merchant'}
                value={payInForm.mchId}
                onChange={(v) => setPayInForm((p) => ({ ...p, mchId: v }))}
                placeholder="999808888"
                mono
              />
              <Field
                label="pay_type"
                hint="Doc BD channel 2220"
                value={payInForm.payType}
                onChange={(v) => setPayInForm((p) => ({ ...p, payType: v }))}
                placeholder="2220"
                mono
                required
              />
              <div className="sm:col-span-2">
                <Field
                  label="Pay-In Secret Key Override"
                  hint={
                    configStatus?.envConfigured.payInKey
                      ? 'Env key active on server'
                      : 'Doc Pay-In test key active on server'
                  }
                  type="password"
                  value={payInForm.payInKey}
                  onChange={(v) => setPayInForm((p) => ({ ...p, payInKey: v }))}
                  placeholder="Leave blank to use doc Pay-In test key"
                  mono
                />
              </div>
              <Field
                label="mch_order_no"
                hint="Unique per order"
                value={payInForm.mchOrderNo}
                onChange={(v) => setPayInForm((p) => ({ ...p, mchOrderNo: v }))}
                mono
                required
              />
              <Field
                label="trade_amount"
                hint="Max 2 decimals"
                value={payInForm.tradeAmount}
                onChange={(v) => setPayInForm((p) => ({ ...p, tradeAmount: v }))}
                placeholder="100.00"
                mono
                required
              />
              <Field
                label="goods_name"
                hint="Max 50 bytes"
                value={payInForm.goodsName}
                onChange={(v) => setPayInForm((p) => ({ ...p, goodsName: v }))}
                required
              />
              <Field
                label="payer_name"
                hint="Required for BD"
                value={payInForm.payerName}
                onChange={(v) => setPayInForm((p) => ({ ...p, payerName: v }))}
                required
              />
              <div className="sm:col-span-2">
                <Field
                  label="notify_url"
                  hint="Async webhook URL"
                  value={payInForm.notifyUrl}
                  onChange={(v) => setPayInForm((p) => ({ ...p, notifyUrl: v }))}
                  mono
                  required
                />
              </div>
              <Field
                label="page_url"
                hint="Optional redirect"
                value={payInForm.pageUrl}
                onChange={(v) => setPayInForm((p) => ({ ...p, pageUrl: v }))}
                placeholder="https://..."
                mono
              />
              <Field
                label="mch_return_msg"
                hint="Optional passthrough"
                value={payInForm.mchReturnMsg}
                onChange={(v) => setPayInForm((p) => ({ ...p, mchReturnMsg: v }))}
                placeholder="Omitted if empty"
              />
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field
                label="mch_id"
                hint={configStatus?.envConfigured.mchId ? 'Env configured' : 'Doc test merchant'}
                value={payOutForm.mchId}
                onChange={(v) => setPayOutForm((p) => ({ ...p, mchId: v }))}
                placeholder="999808888"
                mono
              />
              <Field
                label="bank_code"
                hint="Refer to bank codes"
                value={payOutForm.bankCode}
                onChange={(v) => setPayOutForm((p) => ({ ...p, bankCode: v }))}
                placeholder="IDPT0001"
                mono
                required
              />
              <div className="sm:col-span-2">
                <Field
                  label="Pay-Out Secret Key Override"
                  hint={
                    configStatus?.envConfigured.payOutKey
                      ? 'Env key active on server'
                      : 'Doc Pay-Out test key active on server'
                  }
                  type="password"
                  value={payOutForm.payOutKey}
                  onChange={(v) => setPayOutForm((p) => ({ ...p, payOutKey: v }))}
                  placeholder="Leave blank to use doc Pay-Out test key"
                  mono
                />
              </div>
              <Field
                label="mch_transferId"
                hint="Unique per transfer"
                value={payOutForm.mchTransferId}
                onChange={(v) => setPayOutForm((p) => ({ ...p, mchTransferId: v }))}
                mono
                required
              />
              <Field
                label="transfer_amount"
                hint="Integer only (no decimals)"
                value={payOutForm.transferAmount}
                onChange={(v) => setPayOutForm((p) => ({ ...p, transferAmount: v }))}
                placeholder="100"
                mono
                required
              />
              <Field
                label="receive_name"
                hint=">5 letters, no digits/symbols"
                value={payOutForm.receiveName}
                onChange={(v) => setPayOutForm((p) => ({ ...p, receiveName: v }))}
                required
              />
              <Field
                label="receive_account"
                hint="11 digits starting with 0"
                value={payOutForm.receiveAccount}
                onChange={(v) => setPayOutForm((p) => ({ ...p, receiveAccount: v }))}
                placeholder="01712345678"
                mono
                required
              />
              <div className="sm:col-span-2">
                <Field
                  label="back_url"
                  hint="Optional async webhook"
                  value={payOutForm.backUrl}
                  onChange={(v) => setPayOutForm((p) => ({ ...p, backUrl: v }))}
                  mono
                />
              </div>
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
              <AlertCircle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex items-center justify-between border-t border-slate-100 pt-4">
            <span className="text-xs text-slate-500">
              Signed via Express <code className="font-mono">/api/nekpayment/{mode}</code>
            </span>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{submitting ? 'Sending Request...' : `Send ${mode === 'payin' ? 'Pay-In' : 'Pay-Out'} Request`}</span>
            </button>
          </div>
        </form>

        {/* Inspection Column */}
        <div className="lg:col-span-5 space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="text-sm font-semibold text-slate-900">Response & Signature Trace</h2>
            {!result ? (
              <p className="mt-3 text-xs leading-relaxed text-slate-500">
                Submit a request on the left to inspect the exact ASCII-sorted signing string (secret masked), MD5 digest, HTTP response, and sync signature verification result.
              </p>
            ) : (
              <div className="mt-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 text-xs">
                  <span className="font-mono text-slate-600">HTTP {result.responseStatus}</span>
                  {result.responseSignatureValid === true && (
                    <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Response Sign Verified
                    </span>
                  )}
                  {result.responseSignatureValid === false && (
                    <span className="inline-flex items-center gap-1 font-medium text-red-700">
                      <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      Response Sign Mismatch
                    </span>
                  )}
                  {result.responseSignatureValid === null && (
                    <span className="text-slate-500">No response sign returned</span>
                  )}
                </div>

                {safePayInfoUrl && (
                  <a
                    href={safePayInfoUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-900 hover:bg-emerald-100 transition-colors"
                  >
                    <span>Open Checkout Link (payInfo)</span>
                    <ArrowUpRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </a>
                )}

                <div>
                  <div className="text-xs font-medium text-slate-700 mb-1">
                    Canonical String (Key Masked)
                  </div>
                  <pre className="rounded-lg bg-slate-950 p-3 text-[11px] leading-5 text-slate-200 overflow-x-auto font-mono">
                    {result.maskedCanonicalString}
                  </pre>
                </div>

                <div>
                  <div className="text-xs font-medium text-slate-700 mb-1">
                    Gateway JSON Response
                  </div>
                  <pre className="rounded-lg bg-slate-950 p-3 text-[11px] leading-5 text-slate-200 overflow-x-auto font-mono">
                    {JSON.stringify(result.responseData, null, 2)}
                  </pre>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function Field({
  label,
  hint,
  value,
  onChange,
  placeholder,
  mono = false,
  required = false,
  type = 'text',
}: {
  label: string;
  hint?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  mono?: boolean;
  required?: boolean;
  type?: 'text' | 'password';
}) {
  return (
    <label className="block space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className={`font-medium text-slate-800 ${mono ? 'font-mono' : ''}`}>
          {label}
          {required && <span className="text-red-600 ml-0.5">*</span>}
        </span>
        {hint && <span className="text-[11px] text-slate-500 truncate">{hint}</span>}
      </div>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        required={required}
        className={`w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none ${
          mono ? 'font-mono' : ''
        }`}
      />
    </label>
  );
}
