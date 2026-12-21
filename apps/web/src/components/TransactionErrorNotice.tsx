"use client";

import type { MappedTransactionError } from "@/lib/transactionErrors";

type TransactionErrorNoticeProps = {
  mapped: MappedTransactionError;
  className?: string;
};

/**
 * Renders catalog title/body/CTA. Unknown failures keep a collapsible diagnostic.
 */
export function TransactionErrorNotice({
  mapped,
  className,
}: TransactionErrorNoticeProps) {
  return (
    <div className={className}>
      <p className="font-medium">{mapped.title}</p>
      <p className="mt-1">{mapped.message}</p>
      <p className="mt-1 text-xs opacity-80">{mapped.cta}</p>
      {mapped.showDetail && mapped.diagnostic ? (
        <details className="mt-2">
          <summary className="cursor-pointer text-xs">Technical detail</summary>
          <pre className="mt-1 max-h-32 overflow-auto whitespace-pre-wrap break-words font-mono text-xs [overflow-wrap:anywhere]">
            {mapped.diagnostic}
          </pre>
        </details>
      ) : null}
    </div>
  );
}
