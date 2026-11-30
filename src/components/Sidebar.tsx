import {
  BarChart3,
  Boxes,
  Mountain,
  Package,
  Printer,
  Receipt,
  Settings,
  ShoppingBag,
  Store,
  X,
} from 'lucide-react';
import type { NavTab } from '../types/pos';
import type { ThermalPrinterConnection } from '../utils/thermalPrinter';

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  lowStockCount: number;
  pendingOrdersCount: number;
  printerConnection: ThermalPrinterConnection | null;
  storeName: string;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  icon: typeof Store;
}> = [
  { id: 'pos', label: 'Kasir POS', icon: Store },
  { id: 'products', label: 'Produk', icon: Package },
  { id: 'stock', label: 'Atur Stok', icon: Boxes },
  { id: 'expenses', label: 'Belanja', icon: ShoppingBag },
  { id: 'reports', label: 'Laporan Keuangan', icon: BarChart3 },
  { id: 'settings', label: 'Pengaturan', icon: Settings },
];

export function Sidebar({
  activeTab,
  onSelectTab,
  lowStockCount,
  pendingOrdersCount,
  printerConnection,
  storeName,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const handleSelect = (id: NavTab) => {
    onSelectTab(id);
    onCloseMobile();
  };

  const navContent = (
    <div className="flex h-full flex-col justify-between bg-[#182820] text-[#E9EFEA]">
      <div>
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-5">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#2B5945] text-[#F2F6F3]">
              <Mountain className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="font-display text-sm font-semibold tracking-tight text-white truncate">
                {storeName}
              </p>
              <p className="text-xs text-[#9BB0A3] truncate">POS &amp; Keuangan</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Tutup menu navigasi"
            className="rounded-lg p-1.5 text-[#9BB0A3] hover:bg-white/10 hover:text-white lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav aria-label="Menu utama" className="mt-4 space-y-1 px-3">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-[#2B5945] text-white'
                    : 'text-[#B8C7BD] hover:bg-white/5 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'pos' && pendingOrdersCount > 0 && (
                  <span
                    aria-label={`${pendingOrdersCount} pesanan masuk`}
                    className="font-mono text-xs tabular-nums text-[#FCD34D]"
                  >
                    {pendingOrdersCount}
                  </span>
                )}
                {item.id === 'stock' && lowStockCount > 0 && (
                  <span
                    aria-label={`${lowStockCount} produk stok menipis`}
                    className="font-mono text-xs tabular-nums text-[#FCD34D]"
                  >
                    {lowStockCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="border-t border-white/10 px-4 py-4 space-y-2.5">
        <button
          type="button"
          onClick={() => handleSelect('settings')}
          aria-label="Pengaturan Printer Thermal"
          className="flex w-full items-center gap-2.5 rounded-lg bg-white/5 px-3 py-2.5 text-left text-xs text-[#C7D4CB] hover:bg-white/10 transition-colors"
        >
          <Printer className="h-4 w-4 shrink-0 text-[#86B89D]" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="font-medium text-white truncate">Printer Thermal</p>
            <p className="text-[11px] text-[#9BB0A3] truncate">
              {printerConnection ? printerConnection.label : 'Mode Cetak Browser / USB'}
            </p>
          </div>
        </button>

        <div className="flex items-center gap-2 px-1 text-[11px] text-[#8FA497]">
          <Receipt className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">Sinkron Real-Time Firestore</span>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="no-print hidden lg:block lg:w-64 lg:shrink-0 border-r border-[#E2E6DF]">
        <div className="sticky top-0 h-screen">{navContent}</div>
      </aside>

      {mobileOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 w-64 max-w-[80vw] h-full">{navContent}</div>
        </div>
      )}
    </>
  );
}
