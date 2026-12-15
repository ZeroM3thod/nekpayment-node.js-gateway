import { Code2, Download, KeyRound, Send, Webhook } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { CodeExplorerView, downloadTextFile } from './components/CodeExplorerView';
import { SandboxTesterView } from './components/SandboxTesterView';
import { SignatureVerifierView } from './components/SignatureVerifierView';
import { WebhookLogsView, type GatewayLogEntry } from './components/WebhookLogsView';
import { NODE_INTEGRATION_FILES } from './data/nodeSnippets';

type ActiveSection = 'code' | 'tester' | 'verifier' | 'webhooks';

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

const NAV_ITEMS: Array<{
  id: ActiveSection;
  label: string;
  breadcrumb: string;
  icon: typeof Code2;
}> = [
  { id: 'code', label: 'Node.js Code', breadcrumb: 'Node.js Integration Code', icon: Code2 },
  { id: 'tester', label: 'API Tester', breadcrumb: 'Pay-In & Pay-Out Tester', icon: Send },
  { id: 'verifier', label: 'MD5 Verifier', breadcrumb: 'Signature Verifier', icon: KeyRound },
  { id: 'webhooks', label: 'Webhook Logs', breadcrumb: 'Webhooks & Order Logs', icon: Webhook },
];

export default function App() {
  const [activeSection, setActiveSection] = useState<ActiveSection>('code');
  const [configStatus, setConfigStatus] = useState<ConfigStatus | null>(null);
  const [logs, setLogs] = useState<GatewayLogEntry[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);

  const fetchConfig = useCallback(async () => {
    try {
      const res = await fetch('/api/config/status');
      if (res.ok) {
        const data = (await res.json()) as ConfigStatus;
        setConfigStatus(data);
      }
    } catch {
      // Ignore transient startup error
    }
  }, []);

  const fetchLogs = useCallback(async () => {
    setLogsLoading(true);
    try {
      const res = await fetch('/api/logs');
      if (res.ok) {
        const data = (await res.json()) as { logs: GatewayLogEntry[] };
        setLogs(data.logs || []);
      }
    } catch {
      // Ignore transient error
    } finally {
      setLogsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchConfig();
    fetchLogs();
  }, [fetchConfig, fetchLogs]);

  async function handleClearLogs() {
    await fetch('/api/logs', { method: 'DELETE' });
    setLogs([]);
  }

  const currentNav = NAV_ITEMS.find((item) => item.id === activeSection) ?? NAV_ITEMS[0];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col border-r border-slate-200 bg-white">
        <div className="px-6 py-5 border-b border-slate-200">
          <div className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
            NekPayment Gateway
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Node.js &amp; Express Integration
          </div>
        </div>

        <nav className="flex-1 p-4 space-y-1" aria-label="Primary Navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = item.id === activeSection;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveSection(item.id)}
                className={`w-full flex items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </span>
                {item.id === 'webhooks' && logs.length > 0 && (
                  <span
                    className={`text-xs font-mono tabular-nums ${
                      isActive ? 'text-slate-300' : 'text-slate-500'
                    }`}
                  >
                    {logs.length}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 p-4 text-xs text-slate-500 space-y-1.5">
          <div className="font-medium text-slate-700">Gateway Endpoints</div>
          <div className="font-mono text-[11px] truncate">/pay/web · Pay-In</div>
          <div className="font-mono text-[11px] truncate">/pay/transfer · Pay-Out</div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar Contract: Breadcrumb on left, 1 primary action on right */}
        <header className="sticky top-0 z-20 flex items-center justify-between gap-8 border-b border-slate-200 bg-white px-6 py-3.5">
          <div className="flex items-center gap-2 text-sm min-w-0">
            <span className="font-semibold text-slate-900 whitespace-nowrap shrink-0 lg:hidden">
              NekPayment
            </span>
            <span className="text-slate-400 lg:hidden" aria-hidden="true">
              /
            </span>
            <span className="hidden lg:inline text-slate-500 whitespace-nowrap shrink-0">
              Integration
            </span>
            <span className="hidden lg:inline text-slate-400" aria-hidden="true">
              /
            </span>
            <span className="font-medium text-slate-900 truncate">
              {currentNav.breadcrumb}
            </span>
          </div>

          <button
            type="button"
            onClick={() =>
              downloadTextFile(
                NODE_INTEGRATION_FILES[0].filename,
                NODE_INTEGRATION_FILES[0].content,
              )
            }
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Download nekpayment.js</span>
          </button>
        </header>

        {/* Mobile Nav Switcher */}
        <div className="lg:hidden border-b border-slate-200 bg-white px-4 py-2 overflow-x-auto">
          <div className="flex items-center gap-1">
            {NAV_ITEMS.map((item) => {
              const isActive = item.id === activeSection;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveSection(item.id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Viewport Container */}
        <main className="flex-1 px-6 py-6 lg:px-8 lg:py-8 max-w-7xl w-full mx-auto">
          {activeSection === 'code' && <CodeExplorerView />}
          {activeSection === 'tester' && (
            <SandboxTesterView
              configStatus={configStatus}
              onTransactionRecorded={() => {
                fetchLogs();
              }}
            />
          )}
          {activeSection === 'verifier' && <SignatureVerifierView />}
          {activeSection === 'webhooks' && (
            <WebhookLogsView
              logs={logs}
              loading={logsLoading}
              defaultNotifyUrl={configStatus?.defaultNotifyUrl || '/api/webhooks/nekpayment/payin'}
              defaultBackUrl={configStatus?.defaultBackUrl || '/api/webhooks/nekpayment/payout'}
              onRefresh={fetchLogs}
              onClear={handleClearLogs}
            />
          )}
        </main>
      </div>
    </div>
  );
}
