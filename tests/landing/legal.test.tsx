import React from "react";
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import Legal, { LEGAL_PLACEHOLDERS, type LegalDocId } from "../../client/src/pages/Legal";
import Landing from "../../client/src/pages/Landing";

function renderDoc(doc: LegalDocId) {
  const path = doc === "terms" ? "/terms" : doc === "privacy" ? "/privacy" : "/refunds";
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path={path} element={<Legal doc={doc} />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("legal pages", () => {
  it.each([
    ["terms", "Terms of Service"],
    ["privacy", "Privacy Policy"],
    ["refunds", "Refund Policy"],
  ] as const)("renders %s with the placeholders still visible", (doc, title) => {
    renderDoc(doc);
    expect(screen.getByRole("heading", { level: 1, name: title })).toBeInTheDocument();
    expect(screen.getByText(/needs legal review/i)).toBeInTheDocument();
    const box = screen.getByTestId("legal-placeholders");
    for (const token of LEGAL_PLACEHOLDERS) {
      expect(box.textContent).toContain(token);
      expect(screen.getByTestId(`legal-${doc}`).textContent).toContain(token);
    }
  });

  it("states the decisions that are already made", () => {
    renderDoc("terms");
    const terms = screen.getByTestId("legal-terms").textContent ?? "";
    expect(terms).toMatch(/seller of record/i);
    expect(terms).toMatch(/Stripe, or an affiliate of Stripe/);
    expect(terms).toMatch(/VAT/);
    expect(terms).toContain("40% off for the first 100 organizations, for 12 months");
    expect(terms).toMatch(/base prices and to extra human seats only/);
    expect(terms).toMatch(/Apache License 2\.0/);
    expect(terms).toMatch(/free to run yourself/);
    expect(terms).not.toMatch(/SOC 2 report is available/i);

    renderDoc("refunds");
    const refunds = screen.getByTestId("legal-refunds").textContent ?? "";
    expect(refunds).toMatch(/full refund of the first payment/);
    expect(refunds).toMatch(/within 14 days/);
    expect(refunds).toMatch(/approved automatically/);
    expect(refunds).toMatch(/Apache License 2\.0/);
  });

  it("links the three pages from the landing footer", () => {
    render(
      <MemoryRouter>
        <Landing />
      </MemoryRouter>,
    );
    const footer = screen.getByTestId("footer-legal");
    expect(footer.querySelector('a[href="/terms"]')).toHaveTextContent("Terms");
    expect(footer.querySelector('a[href="/privacy"]')).toHaveTextContent("Privacy");
    expect(footer.querySelector('a[href="/refunds"]')).toHaveTextContent("Refunds");
  });
});
