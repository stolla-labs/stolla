# Security policy

## Reporting a vulnerability

Do not open a public issue, pull request, or discussion for a vulnerability
that has not been fixed.

Report it privately through
[GitHub private vulnerability reporting](https://github.com/stolla-labs/stolla/security/advisories/new).
Include the affected component, steps to reproduce, the expected impact, and
the commit or deployment you tested.

Stolla is maintained by volunteers. Reports are reviewed as soon as possible,
but no response time is guaranteed. There is no bug bounty program and no
payment or reward is offered.

## What not to include

- Private keys, secret keys (`S...`), seed phrases, or recovery words.
- Real API tokens, JWTs, or credentials. Redact them and describe where they
  appear.
- Personal data of other people.

## Scope

In scope: the web app in `apps/web` (including its API routes) and the Soroban
contracts in `contracts/`.

Out of scope: third-party wallets, Stellar network infrastructure, IPFS
gateways, hosting providers, social engineering, denial-of-service testing,
and scanner output without demonstrated impact.

The same guidance is published in the app at `/security`.
