import { Check, CheckCircle2, Copy, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { DOC_SIGNATURE_PRESETS } from '../data/nodeSnippets';

interface ParamRow {
  id: string;
  key: string;
  value: string;
}

export function SignatureVerifierView() {
  const [activePresetId, setActivePresetId] = useState<string>(DOC_SIGNATURE_PRESETS[0].id);
  const [rows, setRows] = useState<ParamRow[]>(() =>
    Object.entries(DOC_SIGNATURE_PRESETS[0].params).map(([key, value], idx) => ({
      id: `row_${idx}`,
      key,
      value,
    })),
  );
  const [secretKey, setSecretKey] = useState('');
  const [expectedHash, setExpectedHash] = useState(DOC_SIGNATURE_PRESETS[0].expectedHash);
  const [computed, setComputed] = useState<{
    canonicalString: string;
    sign: string;
    sortedKeys: string[];
    usingPresetKey?: boolean;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const params: Record<string, string> = {};
    for (const row of rows) {
      if (row.key.trim()) {
        params[row.key.trim()] = row.value;
      }
    }

    let cancelled = false;
    fetch('/api/nekpayment/sign', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        params,
        secretKey,
        presetId: secretKey.trim() ? undefined : activePresetId,
      }),
    })
      .then((res) => res.json())
      .then((data) => {
        if (!cancelled && data.sign) {
          setComputed(data);
        }
      })
      .catch(() => {
        // Ignore transient network errors while typing
      });

    return () => {
      cancelled = true;
    };
  }, [rows, secretKey, activePresetId]);

  function loadPreset(presetId: string) {
    const found = DOC_SIGNATURE_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    setActivePresetId(found.id);
    setRows(
      Object.entries(found.params).map(([key, value], idx) => ({
        id: `preset_${presetId}_${idx}`,
        key,
        value,
      })),
    );
    setExpectedHash(found.expectedHash);
  }

  function addRow() {
    setRows((prev) => [...prev, { id: `row_${Date.now()}`, key: '', value: '' }]);
  }

  function updateRow(id: string, field: 'key' | 'value', val: string) {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, [field]: val } : r)));
  }

  function removeRow(id: string) {
    setRows((prev) => prev.filter((r) => r.id !== id));
  }

  const normalizedExpected = expectedHash.trim().toLowerCase();
  const isMatch = Boolean(computed && normalizedExpected && computed.sign === normalizedExpected);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          MD5 Signature Verifier
        </h1>
        <p className="mt-1 text-sm text-slate-600 max-w-2xl">
          Inspect the exact ASCII-sorted <code className="font-mono text-slate-800">k=v&amp;...&amp;key=SECRET</code> source string and lowercase MD5 digest produced by the Node.js SDK. Load any documentation test vector below to verify an exact match immediately.
        </p>
      </div>

      {/* Presets Row */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {DOC_SIGNATURE_PRESETS.map((preset) => {
          const isSelected = preset.id === activePresetId;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => loadPreset(preset.id)}
              className={`text-left rounded-xl border p-3.5 transition-colors ${
                isSelected
                  ? 'border-slate-900 bg-white'
                  : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70'
              }`}
            >
              <div className="text-xs font-semibold text-slate-900">{preset.label}</div>
              <div className="mt-1 text-[11px] leading-relaxed text-slate-500">
                {preset.description}
              </div>
              <div className="mt-2 font-mono text-[11px] text-slate-700 truncate">
                Expected: {preset.expectedHash}
              </div>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Parameters Editor */}
        <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-sm font-semibold text-slate-900">Payload Parameters</h2>
            <button
              type="button"
              onClick={addRow}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Add Field</span>
            </button>
          </div>

          <div className="space-y-2">
            {rows.map((row) => (
              <div key={row.id} className="grid grid-cols-12 gap-2 items-center">
                <input
                  type="text"
                  value={row.key}
                  onChange={(e) => updateRow(row.id, 'key', e.target.value)}
                  placeholder="param_key"
                  aria-label="Parameter key"
                  className="col-span-5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-mono text-slate-900 focus:border-slate-900 focus:outline-none"
                />
                <input
                  type="text"
                  value={row.value}
                  onChange={(e) => updateRow(row.id, 'value', e.target.value)}
                  placeholder="value"
                  aria-label="Parameter value"
                  className="col-span-6 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-mono text-slate-900 focus:border-slate-900 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => removeRow(row.id)}
                  aria-label="Remove field"
                  className="col-span-1 flex items-center justify-center rounded-lg p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-800">
                Secret Key Override
              </span>
              <input
                type="text"
                value={secretKey}
                onChange={(e) => setSecretKey(e.target.value)}
                placeholder="Blank = using doc example key on server"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-mono text-slate-900 focus:border-slate-900 focus:outline-none"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-800">Expected Sign (Optional Compare)</span>
              <input
                type="text"
                value={expectedHash}
                onChange={(e) => setExpectedHash(e.target.value)}
                placeholder="32-char lowercase MD5"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-mono text-slate-900 focus:border-slate-900 focus:outline-none"
              />
            </label>
          </div>
        </div>

        {/* Result Column */}
        <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-sm font-semibold text-slate-900">Computed MD5 Output</h2>
            {isMatch && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                Exact Hash Match
              </span>
            )}
          </div>

          <div>
            <div className="text-xs font-medium text-slate-700 mb-1">
              Sorted Keys ({computed?.sortedKeys.length ?? 0})
            </div>
            <div className="text-xs font-mono text-slate-600 leading-relaxed">
              {computed?.sortedKeys.join(' · ') || '—'}
            </div>
          </div>

          <div>
            <div className="text-xs font-medium text-slate-700 mb-1">
              Pre-Hash Canonical String
            </div>
            <pre className="rounded-lg bg-slate-950 p-3 text-[11px] leading-5 text-slate-200 overflow-x-auto font-mono whitespace-pre-wrap break-all">
              {computed?.canonicalString || '—'}
            </pre>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-medium text-slate-700">MD5 Lowercase Digest</span>
              {computed?.sign && (
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(computed.sign);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                  }}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
                >
                  {copied ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-600" aria-hidden="true" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" aria-hidden="true" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              )}
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 font-mono text-xs font-semibold text-slate-900 break-all">
              {computed?.sign || '—'}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
