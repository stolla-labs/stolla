import { beforeEach, describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { IncidentBanner } from "./IncidentBanner";
import {
  INCIDENT_DISMISS_SESSION_KEY,
  parseIncidentPayload,
} from "@/lib/incidentBanner";

describe("IncidentBanner and payload parser", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
  });

  it("parses valid payloads and hides when null or empty", () => {
    expect(parseIncidentPayload(null)).toBeNull();
    expect(parseIncidentPayload("")).toBeNull();
    expect(parseIncidentPayload({ severity: "warn", message: "" })).toBeNull();

    const parsed = parseIncidentPayload(
      JSON.stringify({
        id: "inc-1",
        severity: "warn",
        message: "RPC latency elevated",
        statusUrl: "https://status.stellar.org",
      }),
    );
    expect(parsed).toEqual({
      id: "inc-1",
      severity: "warn",
      message: "RPC latency elevated",
      statusUrl: "https://status.stellar.org",
      statusLabel: undefined,
    });
  });

  it("renders null cleanly without mounting a banner", () => {
    const { container } = render(<IncidentBanner initialIncident={null} />);
    expect(container.firstChild).toBeNull();
  });

  it("renders warn banner, allows session dismiss, and does not persist critical dismiss", () => {
    const { rerender } = render(
      <IncidentBanner
        initialIncident={{
          id: "warn-1",
          severity: "warn",
          message: "Indexer lagging",
          statusUrl: "https://status.stellar.org",
        }}
      />,
    );

    const warnBanner = screen.getByTestId("incident-banner");
    expect(warnBanner.getAttribute("data-severity")).toBe("warn");
    expect(warnBanner.textContent).toContain("Indexer lagging");

    fireEvent.click(screen.getByRole("button", { name: "Dismiss incident banner" }));
    expect(screen.queryByTestId("incident-banner")).toBeNull();
    expect(window.sessionStorage.getItem(INCIDENT_DISMISS_SESSION_KEY)).toBe("warn-1");

    window.sessionStorage.clear();
    rerender(
      <IncidentBanner
        initialIncident={{
          id: "crit-1",
          severity: "critical",
          message: "Horizon outage",
        }}
      />,
    );
    const critBanner = screen.getByTestId("incident-banner");
    expect(critBanner.getAttribute("data-severity")).toBe("critical");
    fireEvent.click(screen.getByRole("button", { name: "Dismiss incident banner" }));
    expect(window.sessionStorage.getItem(INCIDENT_DISMISS_SESSION_KEY)).toBeNull();
  });
});
