import type { Metadata } from "next";

export const SECURITY_REPORT_URL =
  "https://github.com/stolla-labs/stolla/security/advisories/new";

export const metadata: Metadata = {
  title: "Security and responsible disclosure | Stolla",
  description:
    "How to privately report a vulnerability in Stolla, what is in scope, and what to leave out of a report.",
};

const IN_SCOPE = [
  "The web app in apps/web, including its API routes (for example /api/ipfs/pin and the notification webhooks).",
  "The Soroban contracts in contracts/ (community factory, membership NFT, governor).",
  "Authorization bypasses, such as acting as another member or creator, or voting without holding voting power.",
  "Flaws that could move, lock, or mint assets or voting power unexpectedly.",
  "Server-side leaks of secrets such as the Pinata JWT or notification bot tokens.",
  "Cross-site scripting or injection through proposal, community, or metadata content.",
];

const OUT_OF_SCOPE = [
  "Third-party services and software: wallets, Freighter, Stellar network infrastructure, IPFS gateways, and hosting providers. Report those to their maintainers.",
  "Social engineering, phishing, or physical attacks against maintainers or users.",
  "Denial-of-service or volumetric testing, and automated scanner output with no demonstrated impact.",
  "Missing best-practice headers or settings with no exploitable consequence.",
  "Issues that need a compromised wallet or device, or that affect only an unsupported browser.",
  "Behavior of deployments run by other operators, unless the flaw is in this repository's code.",
];

const NEVER_INCLUDE = [
  "Private keys, secret keys (S...), seed phrases, or wallet recovery words, yours or anyone else's.",
  "Real API tokens, JWTs, or credentials. Redact them and describe where they appear.",
  "Personal data of other people.",
];

function List({ items }: { items: string[] }) {
  return (
    <ul className="mt-3 list-disc space-y-2 pl-5">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  );
}

export default function SecurityPage() {
  return (
    <article className="landing-container max-w-3xl py-28">
      <p className="landing-eyebrow">Security</p>
      <h1 className="landing-section-title">
        Security and responsible disclosure
      </h1>
      <div className="mt-6 space-y-8 text-sm leading-7 text-[var(--lp-text-muted)]">
        <p>
          Stolla is open source and currently runs on Stellar Testnet. If you
          believe you have found a security vulnerability, please report it
          privately so it can be fixed before details become public.
        </p>

        <section aria-labelledby="security-how">
          <h2
            id="security-how"
            className="text-base font-semibold text-[var(--lp-text)]"
          >
            How to report
          </h2>
          <p className="mt-3">
            <strong className="text-[var(--lp-text)]">
              Do not open a public GitHub issue, pull request, or discussion
              for a vulnerability that has not been fixed.
            </strong>{" "}
            Public reports expose users before a patch exists.
          </p>
          <p className="mt-3">
            Use{" "}
            <a
              href={SECURITY_REPORT_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-2"
            >
              GitHub private vulnerability reporting
            </a>{" "}
            on the stolla-labs/stolla repository. Include the affected
            component, the steps to reproduce, the impact you expect, and the
            commit or deployment you tested.
          </p>
          <p className="mt-3">
            Stolla is maintained by volunteers. We will review reports as soon
            as we can, but we do not publish a guaranteed response time. This
            project does not run a bug bounty program and offers no payment or
            reward for reports.
          </p>
        </section>

        <section aria-labelledby="security-never">
          <h2
            id="security-never"
            className="text-base font-semibold text-[var(--lp-text)]"
          >
            What not to include
          </h2>
          <List items={NEVER_INCLUDE} />
          <p className="mt-3">
            Test only against your own accounts on Testnet, and do not access,
            change, or delete data that is not yours.
          </p>
        </section>

        <section aria-labelledby="security-in-scope">
          <h2
            id="security-in-scope"
            className="text-base font-semibold text-[var(--lp-text)]"
          >
            In scope
          </h2>
          <List items={IN_SCOPE} />
        </section>

        <section aria-labelledby="security-out-of-scope">
          <h2
            id="security-out-of-scope"
            className="text-base font-semibold text-[var(--lp-text)]"
          >
            Out of scope
          </h2>
          <List items={OUT_OF_SCOPE} />
        </section>
      </div>
    </article>
  );
}
