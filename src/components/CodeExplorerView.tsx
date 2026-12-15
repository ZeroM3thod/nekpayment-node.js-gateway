import { Check, Copy, Download, FileCode2 } from 'lucide-react';
import { useState } from 'react';
import { NODE_INTEGRATION_FILES, PAYOUT_RESULT_CODES } from '../data/nodeSnippets';

export function downloadTextFile(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function CodeExplorerView() {
  const [activeId, setActiveId] = useState<string>(NODE_INTEGRATION_FILES[0].id);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const activeFile = NODE_INTEGRATION_FILES.find((f) => f.id === activeId) ?? NODE_INTEGRATION_FILES[0];
  const lines = activeFile.content.split('\n');

  async function handleCopy() {
    await navigator.clipboard.writeText(activeFile.content);
    setCopiedId(activeFile.id);
    setTimeout(() => setCopiedId((prev) => (prev === activeFile.id ? null : prev)), 1800);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Node.js Integration Modules
          </h1>
          <p className="mt-1 text-sm text-slate-600 max-w-2xl">
            Zero-dependency Node.js 18+ and Express implementation matching your NekPayment API specification: ASCII-sorted MD5 signing, form-urlencoded Pay-In/Pay-Out requests, and timing-safe webhook callbacks.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => downloadTextFile(activeFile.filename, activeFile.content)}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Download {activeFile.filename}</span>
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
          >
            {copiedId === activeFile.id ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Copy File</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* File Selector Tabs + Code Surface */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/70 px-4 py-2.5">
          <div className="flex items-center gap-1 overflow-x-auto">
            {NODE_INTEGRATION_FILES.map((file) => {
              const isActive = file.id === activeFile.id;
              return (
                <button
                  key={file.id}
                  type="button"
                  onClick={() => setActiveId(file.id)}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'bg-white text-slate-900 border border-slate-200'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80'
                  }`}
                >
                  <FileCode2 className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                  <span className="font-mono">{file.filename}</span>
                </button>
              );
            })}
          </div>
          <span className="text-xs text-slate-500 tabular-nums">
            {lines.length} lines · UTF-8
          </span>
        </div>

        <div className="border-b border-slate-200 bg-white px-4 py-2.5 text-xs text-slate-600">
          {activeFile.summary}
        </div>

        <div className="overflow-x-auto bg-slate-950 text-slate-100">
          <pre className="py-4 text-[12.5px] leading-6 font-mono">
            <code>
              {lines.map((line, index) => (
                <div key={index} className="flex px-4 hover:bg-slate-900/70">
                  <span className="w-10 shrink-0 select-none pr-4 text-right text-slate-500 tabular-nums">
                    {index + 1}
                  </span>
                  <span className="whitespace-pre text-slate-100">{line || ' '}</span>
                </div>
              ))}
            </code>
          </pre>
        </div>
      </div>

      {/* Critical Implementation Rules from Documentation */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-slate-900">
            Integration Checklist & Guardrails
          </h2>
          <dl className="mt-4 space-y-3 text-xs leading-relaxed text-slate-600">
            <div className="flex flex-col gap-0.5 border-b border-slate-100 pb-2.5">
              <dt className="font-medium text-slate-900">01. ASCII Sorting & Empty Field Exclusion</dt>
              <dd>
                Exclude <code className="font-mono text-slate-800">sign</code>, <code className="font-mono text-slate-800">sign_type</code>, <code className="font-mono text-slate-800">signType</code>, and any empty/null fields before signing. Use strict code-point sorting rather than locale-aware sorting.
              </dd>
            </div>
            <div className="flex flex-col gap-0.5 border-b border-slate-100 pb-2.5">
              <dt className="font-medium text-slate-900">02. Pay-Out Sync Failure Rule</dt>
              <dd>
                Never treat a synchronous Pay-Out failure or timeout as final failure. Keep the transfer pending until verified in the merchant portal or confirmed by the async webhook.
              </dd>
            </div>
            <div className="flex flex-col gap-0.5">
              <dt className="font-medium text-slate-900">03. Exact Webhook Acknowledgement</dt>
              <dd>
                Both <code className="font-mono text-slate-800">notify_url</code> and <code className="font-mono text-slate-800">back_url</code> receive <code className="font-mono text-slate-800">application/x-www-form-urlencoded</code> POST requests and must respond with literal <code className="font-mono text-slate-800">success</code> to stop the 8-attempt retry cycle.
              </dd>
            </div>
          </dl>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-slate-900">
            Pay-Out <code className="font-mono font-medium">tradeResult</code> Reference
          </h2>
          <div className="mt-3 overflow-hidden rounded-lg border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2 font-medium">Code</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                  <th className="px-3 py-2 font-medium">Description</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {PAYOUT_RESULT_CODES.map((row) => (
                  <tr key={row.code} className="hover:bg-slate-50/60">
                    <td className="px-3 py-2 font-mono font-medium text-slate-900 tabular-nums">{row.code}</td>
                    <td className="px-3 py-2 font-medium text-slate-800 whitespace-nowrap">{row.label}</td>
                    <td className="px-3 py-2 text-slate-600">{row.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
