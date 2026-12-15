import { CheckCircle2, Play, RefreshCw, Trash2 } from 'lucide-react';
import { useState } from 'react';

export interface GatewayLogEntry {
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

const CATEGORY_LABEL: Record<GatewayLogEntry['category'], string> = {
  payin_request: 'Pay-In API',
  payout_request: 'Pay-Out API',
  payin_webhook: 'Pay-In Webhook',
  payout_webhook: 'Pay-Out Webhook',
};

export function WebhookLogsView({
  logs,
  loading,
  defaultNotifyUrl,
  defaultBackUrl,
  onRefresh,
  onClear,
}: {
  logs: GatewayLogEntry[];
  loading: boolean;
  defaultNotifyUrl: string;
  defaultBackUrl: string;
  onRefresh: () => void;
  onClear: () => void;
}) {
  const [simKind, setSimKind] = useState<'payin' | 'payout'>('payin');
  const [simOrderId, setSimOrderId] = useState('WE123456789');
  const [simAmount, setSimAmount] = useState('100.00');
  const [simTradeResult, setSimTradeResult] = useState('1');
  const [simKey, setSimKey] = useState('');
  const [simOutput, setSimOutput] = useState<{
    webhookResponse: string;
    httpStatus: number;
    maskedCanonicalString: string;
  } | null>(null);
  const [selectedLog, setSelectedLog] = useState<GatewayLogEntry | null>(null);

  async function runWebhookSimulation() {
    const payload: Record<string, string> =
      simKind === 'payin'
        ? {
            tradeResult: simTradeResult,
            mchId: '999808888',
            mchOrderNo: simOrderId,
            oriAmount: simAmount,
            amount: simAmount,
            orderDate: '2026-12-15 12:00:00',
            orderNo: '300001033',
          }
        : {
            tradeResult: simTradeResult,
            merTransferId: simOrderId,
            merNo: '999808888',
            tradeNo: '88888888',
            transferAmount: simAmount,
            applyDate: '2026-12-15 12:00:00',
            version: '1.0',
            respCode: 'SUCCESS',
          };

    const res = await fetch('/api/webhooks/simulate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: simKind, payload, secretKey: simKey }),
    });
    const data = await res.json();
    setSimOutput(data);
    onRefresh();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Webhooks & Transaction Logs
          </h1>
          <p className="mt-1 text-sm text-slate-600 max-w-2xl">
            Live Express endpoints listening at <code className="font-mono text-slate-800">{defaultNotifyUrl}</code> and <code className="font-mono text-slate-800">{defaultBackUrl}</code>.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSelectedLog(null);
              onClear();
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Clear Logs</span>
          </button>
        </div>
      </div>

      {/* Webhook Simulator */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Async Callback Simulator
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Generates a signed callback payload and verifies that the webhook handler responds with literal <code className="font-mono">success</code>.
            </p>
          </div>
          <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setSimKind('payin')}
              className={`rounded-md px-3 py-1 text-xs font-medium whitespace-nowrap ${
                simKind === 'payin' ? 'bg-white text-slate-900' : 'text-slate-600'
              }`}
            >
              Pay-In Callback
            </button>
            <button
              type="button"
              onClick={() => setSimKind('payout')}
              className={`rounded-md px-3 py-1 text-xs font-medium whitespace-nowrap ${
                simKind === 'payout' ? 'bg-white text-slate-900' : 'text-slate-600'
              }`}
            >
              Pay-Out Callback
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-5 items-end">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-700">
              {simKind === 'payin' ? 'mchOrderNo' : 'merTransferId'}
            </span>
            <input
              type="text"
              value={simOrderId}
              onChange={(e) => setSimOrderId(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-mono"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-700">Amount</span>
            <input
              type="text"
              value={simAmount}
              onChange={(e) => setSimAmount(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-mono"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-700">tradeResult</span>
            <select
              value={simTradeResult}
              onChange={(e) => setSimTradeResult(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-mono bg-white"
            >
              <option value="1">1 · Success</option>
              <option value="0">0 · Applied</option>
              <option value="2">2 · Failed</option>
              <option value="3">3 · Rejected</option>
              <option value="4">4 · Processing</option>
            </select>
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-700">Key Override (Optional)</span>
            <input
              type="password"
              value={simKey}
              onChange={(e) => setSimKey(e.target.value)}
              placeholder="Blank = doc test key"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-mono"
            />
          </label>
          <button
            type="button"
            onClick={runWebhookSimulation}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap"
          >
            <Play className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Trigger Webhook</span>
          </button>
        </div>

        {simOutput && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs text-emerald-900">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
              Handler returned HTTP {simOutput.httpStatus} body: <code className="font-mono font-semibold">"{simOutput.webhookResponse}"</code>
            </span>
            <span className="font-mono text-[11px] text-emerald-800 truncate max-w-xl">
              {simOutput.maskedCanonicalString}
            </span>
          </div>
        )}
      </div>

      {/* Transaction & Webhook Log Table */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8 rounded-xl border border-slate-200 bg-white overflow-hidden">
          {loading ? (
            <div className="p-6 space-y-3">
              <div className="h-9 rounded bg-slate-100 animate-pulse" />
              <div className="h-9 rounded bg-slate-100 animate-pulse" />
              <div className="h-9 rounded bg-slate-100 animate-pulse" />
            </div>
          ) : logs.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm font-medium text-slate-900">No gateway events recorded yet</p>
              <p className="mt-1 text-xs text-slate-500">
                Send a Pay-In/Pay-Out request or trigger a simulated webhook above to inspect payloads here.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Time</th>
                    <th className="px-4 py-2.5 font-medium">Event</th>
                    <th className="px-4 py-2.5 font-medium">Merchant Ref</th>
                    <th className="px-4 py-2.5 font-medium text-right">Amount</th>
                    <th className="px-4 py-2.5 font-medium">Status</th>
                    <th className="px-4 py-2.5 font-medium">Sign</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {logs.map((entry) => {
                    const isSelected = selectedLog?.id === entry.id;
                    return (
                      <tr
                        key={entry.id}
                        onClick={() => setSelectedLog(entry)}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-slate-100/80' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="px-4 py-2.5 font-mono text-slate-500 whitespace-nowrap tabular-nums">
                          {new Date(entry.timestamp).toLocaleTimeString()}
                        </td>
                        <td className="px-4 py-2.5 font-medium text-slate-800 whitespace-nowrap">
                          {CATEGORY_LABEL[entry.category]}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-slate-900 whitespace-nowrap">
                          {entry.referenceId}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-right text-slate-900 tabular-nums whitespace-nowrap">
                          {entry.amount}
                        </td>
                        <td className="px-4 py-2.5 text-slate-700 truncate max-w-[180px]">
                          {entry.status}
                        </td>
                        <td className="px-4 py-2.5 whitespace-nowrap">
                          {entry.signatureValid === true
                            ? 'Verified'
                            : entry.signatureValid === false
                              ? 'Invalid'
                              : 'Unchecked'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Selected Payload Inspector */}
        <div className="lg:col-span-4 rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-slate-900">Event Payload</h2>
          {!selectedLog ? (
            <p className="mt-3 text-xs text-slate-500">
              Select any row in the log table to inspect its full JSON or form-urlencoded payload.
            </p>
          ) : (
            <div className="mt-3 space-y-3">
              <div className="text-xs text-slate-600">
                <span>{CATEGORY_LABEL[selectedLog.category]}</span>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span className="font-mono">{selectedLog.gatewayOrderNo}</span>
              </div>
              <pre className="rounded-lg bg-slate-950 p-3 text-[11px] leading-5 text-slate-200 overflow-x-auto font-mono">
                {JSON.stringify(selectedLog.payload, null, 2)}
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
