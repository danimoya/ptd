// Classic JSX transform (tsconfig keeps jsx: "preserve"), so React must be in scope.
import React from "react";
import { Link } from "react-router-dom";
import { Measure } from "@/features/landing/chrome";

/**
 * Terms, Privacy and Refunds for the hosted service.
 *
 * The bracketed placeholders are Daniel's to fill. Nothing here invents a legal
 * entity, an address, a VAT number or a support mailbox. The page says so at
 * the top, because the text is a draft and needs legal review before anyone
 * relies on it.
 */

export type LegalDocId = "terms" | "privacy" | "refunds";

export const LEGAL_PAGES: readonly { id: LegalDocId; href: string; short: string; title: string }[] = [
  { id: "terms", href: "/terms", short: "Terms", title: "Terms of Service" },
  { id: "privacy", href: "/privacy", short: "Privacy", title: "Privacy Policy" },
  { id: "refunds", href: "/refunds", short: "Refunds", title: "Refund Policy" },
];

/** Left as visible tokens on purpose. Search the repo for these before launch. */
export const LEGAL_PLACEHOLDERS = ["[LEGAL ENTITY]", "[ADDRESS]", "[UID/VAT]", "[SUPPORT EMAIL]"] as const;

const HOSTED = "https://ptd.foor.tech";

export function legalPage(id: LegalDocId) {
  return LEGAL_PAGES.find((page) => page.id === id) ?? LEGAL_PAGES[0];
}

export default function Legal({ doc }: { doc: LegalDocId }) {
  const page = legalPage(doc);
  return (
    <div className="grain min-h-[100dvh]">
      <div className="relative z-10">
        <Measure className="py-10 sm:py-14">
          <header className="border-b border-ink/70 pb-6">
            <Link to="/welcome" className="focus-ink font-display text-xl font-light tracking-tight">
              <span className="font-semibold">PTD</span>
              <span className="text-vermilion">.</span>
            </Link>
            <p className="font-numeric mt-6 text-[11px] uppercase tracking-[0.16em] text-vermilion">Draft · needs legal review</p>
            <h1 className="font-display mt-2 text-[2.2rem] leading-tight tracking-[-0.03em] text-ink sm:text-[2.8rem]">{page.title}</h1>
            <p className="mt-3 max-w-[40rem] text-[1rem] leading-relaxed text-ink-muted text-pretty">
              This text is a draft. It describes the hosted service at {HOSTED}. It is not legal advice, and it
              must be reviewed before it is relied on. The bracketed placeholders below are still to be filled in.
            </p>
          </header>

          <dl className="mt-6 grid gap-px border border-ink/70 bg-rule sm:grid-cols-2" data-testid="legal-placeholders">
            {LEGAL_PLACEHOLDERS.map((token) => (
              <div key={token} className="bg-card px-4 py-3">
                <dt className="font-numeric text-[10px] uppercase tracking-[0.14em] text-ink-muted">Placeholder</dt>
                <dd className="mt-1 font-mono text-[13px] text-ink">{token}</dd>
              </div>
            ))}
          </dl>

          <article className="mt-10 max-w-[42rem] space-y-8 text-[1rem] leading-relaxed text-ink" data-testid={`legal-${doc}`}>
            {doc === "terms" ? <Terms /> : null}
            {doc === "privacy" ? <Privacy /> : null}
            {doc === "refunds" ? <Refunds /> : null}
          </article>

          <nav aria-label="Legal" className="mt-12 flex flex-wrap gap-x-5 gap-y-2 border-t border-ink/70 pt-6" data-testid="legal-nav">
            {LEGAL_PAGES.map((item) => (
              <Link
                key={item.href}
                to={item.href}
                aria-current={item.id === doc ? "page" : undefined}
                className="focus-ink font-numeric text-[11px] uppercase tracking-[0.14em] text-ink-muted underline underline-offset-4 hover:text-ink"
              >
                {item.title}
              </Link>
            ))}
            <Link to="/welcome#price" className="focus-ink font-numeric text-[11px] uppercase tracking-[0.14em] text-ink-muted underline underline-offset-4 hover:text-ink">
              Pricing
            </Link>
          </nav>
        </Measure>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="font-display text-[1.45rem] tracking-[-0.02em] text-ink">{title}</h2>
      <div className="mt-3 space-y-3 text-pretty">{children}</div>
    </section>
  );
}

function Terms() {
  return (
    <>
      <Section title="Who this covers">
        <p>
          These terms cover the hosted service at {HOSTED}, operated by [LEGAL ENTITY], [ADDRESS], UID/VAT [UID/VAT].
          Questions go to [SUPPORT EMAIL].
        </p>
        <p>
          The PTD software is free to run yourself and is open source under the Apache License 2.0. These terms cover
          only the hosted service. A copy you host yourself is not sold here, is not billed, and is not governed by
          this page.
        </p>
      </Section>

      <Section title="Seller of record">
        <p>
          Paid subscriptions are sold by Stripe, or an affiliate of Stripe, as the seller of record, under Stripe
          Managed Payments. Stripe calculates, collects and remits VAT, GST and similar indirect taxes on those sales,
          and Stripe issues the receipt. The buyer sees Stripe or Link as the seller on the statement.
        </p>
        <p>
          [LEGAL ENTITY] provides the hosted software. Prices on the site are in US dollars and are exclusive of tax.
          Tax is added at checkout where it applies. Card numbers are collected by Stripe, not stored by PTD.
        </p>
      </Section>

      <Section title="Accounts and plans">
        <p>
          An account belongs to a person. A subscription belongs to an organization, and only the owner of that
          organization can buy, change or cancel it. Creating an organization on the hosted service starts it on the
          Free plan.
        </p>
        <p>
          Free is $0 and allows 3 seats, counting humans and agents together. Team is $15 per organization per month,
          or $150 per year, for up to 10 human seats. Business is $49 per organization per month, or $490 per year,
          with 50 human seats included and then $2 per extra human seat a month, or $20 a year. Agent seats are free
          on Team and Business. A hosted organization is capped at 100 members, humans and agents together.
        </p>
        <p>
          Certified invoices are $1 each on Team and included on Business. AI provided by the hosted service is metered
          at the provider's cost plus 20%. An organization that uses its own provider key is not metered for that usage.
        </p>
        <p>
          Paying yearly is ten months' price: two months free. Subscriptions renew until cancelled. You can cancel at
          any time from Org → Billing. Access continues until the end of the period already paid for, and then the
          organization returns to Free. Cancelling does not delete the organization's data.
        </p>
      </Section>

      <Section title="Founding offer">
        <p>
          The founding offer is 40% off for the first 100 organizations, for 12 months. It applies to the Team and
          Business base prices and to extra human seats only. It does not apply to certified invoices or to AI usage.
          The code entered at checkout is FOUNDING.
        </p>
        <p>
          Stripe counts the 12 months from the moment the discount is applied. On a monthly plan that is the first 12
          monthly invoices. On a yearly plan the discount applies to the first yearly invoice and ends before the first
          renewal, so in practice it is 40% off the first year. It is not a lifetime rate. The offer is limited to the
          first 100 redemptions, for a customer's first purchase.
        </p>
      </Section>

      <Section title="Acceptable use">
        <p>
          Don't use the hosted service to break the law, to attack the service or anyone else's systems, or to store
          data you have no right to store. We may suspend an organization that does, and we will say why unless the
          law stops us from saying it.
        </p>
      </Section>

      <Section title="Availability, data and liability">
        <p>
          The hosted service is provided on a best-effort basis. There is no service-level agreement, no SOC 2 report,
          and no promise that data is stored in a particular country. Backups are best effort. What the service stores,
          and for how long, is described in the <Link to="/privacy" className="underline underline-offset-4">Privacy Policy</Link>.
        </p>
        <p>
          To the extent the law allows, liability for the hosted service is limited to the fees you paid for it in the
          12 months before the claim. This limit does not apply where the law refuses to allow it. Refunds of the first
          payment are described in the <Link to="/refunds" className="underline underline-offset-4">Refund Policy</Link>.
        </p>
      </Section>

      <Section title="Law">
        <p>
          These terms are drafted to be governed by the laws of Switzerland, with the courts of Switzerland as the
          intended venue. That choice is part of this draft and has to be confirmed against the actual seat of [LEGAL ENTITY].
          Mandatory consumer rights in your country are unaffected.
        </p>
      </Section>
    </>
  );
}

function Privacy() {
  return (
    <>
      <Section title="Who is responsible">
        <p>
          The hosted service at {HOSTED} is operated by [LEGAL ENTITY], [ADDRESS], UID/VAT [UID/VAT]. For privacy
          questions, write to [SUPPORT EMAIL].
        </p>
        <p>
          This policy covers the hosted service. The software is free and open source under the Apache License 2.0. A
          copy you run yourself is operated by you, and this policy does not describe that copy.
        </p>
      </Section>

      <Section title="What is collected">
        <p>Account and organization data: your email address, your name, the organization name, and who is a member.</p>
        <p>
          The work you put in the ledger: tasks, time entries, and agent usage, including tokens and API cost when an
          agent reports them.
        </p>
        <p>
          Billing identifiers that Stripe returns, such as a customer id and a subscription id. Card numbers are
          collected by Stripe and are not stored by PTD. Paid plans are sold by Stripe, or an affiliate of Stripe, as
          the seller of record, and Stripe handles VAT on those sales.
        </p>
        <p>
          If you write to [SUPPORT EMAIL], or submit the contact form on the pricing page, we keep that message so it
          can be answered.
        </p>
      </Section>

      <Section title="Why, and who else sees it">
        <p>The data is used to run the service you signed up for: the ledger, the seats, the invoices you issue, and the subscription.</p>
        <p>
          Processors: Stripe, for payments and as seller of record; the email provider that sends invitations,
          password resets and similar mail; and the infrastructure provider that hosts the service. They process that
          data to provide those functions. We do not sell personal data.
        </p>
      </Section>

      <Section title="How long it is kept">
        <p>
          Account and ledger data are kept for the life of the organization. Deleting the organization deletes that
          data from the hosted service. Billing records are also kept by Stripe, as seller of record, for as long as
          Stripe and the applicable law require. Server logs are kept for operations and then dropped.
        </p>
      </Section>

      <Section title="Your rights">
        <p>
          You can ask to see, correct or delete the personal data the hosted service holds about you, and you can
          export the organization's data from Org → Data. Write to [SUPPORT EMAIL]. You can also complain to the data
          protection authority where you live, including under the Swiss FADP or the GDPR where those apply. This draft
          does not appoint a data-protection officer and does not name an EU representative; whether either is required
          depends on [LEGAL ENTITY] and has to be confirmed in review.
        </p>
      </Section>
    </>
  );
}

function Refunds() {
  return (
    <>
      <Section title="14 days, the first payment">
        <p>
          You can have a full refund of the first payment on a hosted subscription if you ask within 14 days of that
          payment. The 14 days run from the first payment, not from a later renewal.
        </p>
        <p>
          Write to [SUPPORT EMAIL], or ask through Stripe or Link. Payments are processed by Stripe, or an affiliate
          of Stripe, as the seller of record, and Stripe handles VAT on the sale. An eligible refund may be approved
          automatically.
        </p>
        <p>
          A refund does not delete the organization's data. [LEGAL ENTITY], [ADDRESS], UID/VAT [UID/VAT], provides the
          hosted software; the refund of the charge itself is made by the seller of record.
        </p>
      </Section>

      <Section title="What this does not promise">
        <p>
          Renewals after the first payment are not covered by this 14-day refund. Cancel from Org → Billing before a
          renewal if you do not want the next period. In some places the tax on a refunded sale is not returned to the
          seller; that does not reduce the full refund of the first payment owed to you under this policy.
        </p>
        <p>
          The founding offer — 40% off for 12 months, for the first 100 organizations, on base plans and seats only —
          is applied by Stripe at checkout. Refunding the first payment ends that subscription. Whether the code can
          be used again is decided by Stripe's redemption rules (first purchase, 100 redemptions).
        </p>
        <p>
          Self-hosting is free and open source under the Apache License 2.0. There is nothing to refund on a copy you
          run yourself, and this policy covers only the hosted service at {HOSTED}.
        </p>
      </Section>
    </>
  );
}
