import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { TransactionErrorNotice } from "@/components/TransactionErrorNotice";
import { mapTransactionError } from "@/lib/transactionErrors";

describe("TransactionErrorNotice", () => {
  it("renders catalog title, body, and CTA", () => {
    const mapped = mapTransactionError(new Error("User rejected the request"));
    render(<TransactionErrorNotice mapped={mapped} />);
    expect(screen.getByText(mapped.title)).toBeInTheDocument();
    expect(screen.getByText(mapped.message)).toBeInTheDocument();
    expect(screen.getByText(mapped.cta)).toBeInTheDocument();
    expect(screen.queryByText("Technical detail")).not.toBeInTheDocument();
  });

  it("shows a safe generic message and collapsible detail for unknown errors", () => {
    const mapped = mapTransactionError(new Error("weird opaque blob"));
    render(<TransactionErrorNotice mapped={mapped} />);
    expect(screen.getAllByText(/Something went wrong/i).length).toBeGreaterThan(0);
    const detail = screen.getByText("Technical detail").closest("details");
    expect(detail).not.toBeNull();
    expect(detail).not.toHaveAttribute("open");
    expect(detail).toHaveTextContent("weird opaque blob");
  });
});
