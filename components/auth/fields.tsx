import type { InputHTMLAttributes, ReactNode } from 'react';

export const PRIMARY_BUTTON =
  'w-full bg-neuro-primary text-white px-6 py-3 rounded-lg font-medium hover:bg-neuro-dark transition-colors disabled:opacity-50 disabled:cursor-not-allowed';
export const TEXT_LINK = 'font-medium text-neuro-primary hover:text-neuro-accent hover:underline';

export function Message({ tone, children }: { tone: 'error' | 'info'; children: ReactNode }) {
  const colors =
    tone === 'error'
      ? 'bg-red-50 border-red-200 text-red-700'
      : 'bg-green-50 border-green-200 text-green-800';
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={`border px-4 py-3 rounded-sm text-sm ${colors}`}>
      {children}
    </div>
  );
}

export function Field({
  id,
  label,
  hint,
  ...input
}: { id: string; label: string; hint?: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-gray-700 mb-1">
        {label}
      </label>
      <input
        id={id}
        name={id}
        required
        aria-describedby={hint ? `${id}-hint` : undefined}
        className="w-full px-4 py-2 border border-gray-300 rounded-lg text-gray-900 focus:ring-2 focus:ring-neuro-primary focus:border-transparent"
        {...input}
      />
      {hint && (
        <p id={`${id}-hint`} className="mt-1 text-xs text-gray-500">
          {hint}
        </p>
      )}
    </div>
  );
}

export function Divider() {
  return (
    <div className="flex items-center gap-3 text-xs uppercase tracking-wide text-gray-400">
      <span className="h-px flex-1 bg-gray-200" />
      or
      <span className="h-px flex-1 bg-gray-200" />
    </div>
  );
}
