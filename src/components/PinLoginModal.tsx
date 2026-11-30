import { useState, type FormEvent } from 'react';
import { KeyRound, X } from 'lucide-react';
import { verifyCashierPin } from '../utils/posCalculations';

interface PinLoginModalProps {
  configuredPin: string;
  onSuccess: () => void;
  onClose: () => void;
}

export function PinLoginModal({ configuredPin, onSuccess, onClose }: PinLoginModalProps) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!verifyCashierPin(pin, configuredPin)) {
      setError('PIN tidak sesuai. Silakan periksa kembali dan coba lagi.');
      return;
    }
    setError(null);
    onSuccess();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pin-login-title"
    >
      <div className="w-full max-w-sm rounded-xl border border-[#E2E6DF] bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-[#E2E6DF] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#EDF2EE] text-[#1E4D3B]">
              <KeyRound className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2 id="pin-login-title" className="font-display text-base font-semibold text-[#18221D]">
                Masuk Mode Kasir
              </h2>
              <p className="text-xs text-[#56635B]">Masukkan PIN akses kasir / admin</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog PIN"
            className="rounded-lg p-1.5 text-[#56635B] hover:bg-[#F2F4F0]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && (
            <div
              role="alert"
              className="rounded-lg border border-[#B91C1C]/25 bg-[#B91C1C]/10 px-3.5 py-2.5 text-xs font-medium text-[#7F1D1D]"
            >
              {error}
            </div>
          )}

          <div>
            <label htmlFor="cashier-pin-input" className="block text-xs font-medium text-[#18221D] mb-1.5">
              PIN Kasir
            </label>
            <input
              id="cashier-pin-input"
              type="password"
              inputMode="numeric"
              autoFocus
              required
              value={pin}
              onChange={(e) => {
                setPin(e.target.value);
                if (error) setError(null);
              }}
              placeholder="Masukkan PIN..."
              className="w-full rounded-lg border border-[#E2E6DF] bg-[#FAFBF9] px-3.5 py-2.5 text-center font-mono text-lg tracking-widest text-[#18221D] focus:border-[#1E4D3B] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#E2E6DF] px-4 py-2 text-xs font-medium text-[#56635B] hover:bg-[#F6F7F4]"
            >
              Batal
            </button>
            <button
              type="submit"
              className="rounded-lg bg-[#1E4D3B] px-5 py-2 text-xs font-semibold text-white hover:bg-[#163B2D]"
            >
              Masuk
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
