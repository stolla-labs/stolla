# Creator membership analytics

Issue [#485](https://github.com/stolla-labs/stolla/issues/485) adds an owner-only
panel on community detail and settings. Creators can see whether a launch is
converting without a hosted indexer.

## Who can see it

The panel uses the same owner check as community settings
(`canEditCommunitySettings`). Non-owners, disconnected wallets, and members do
not see the section. Invite query flags never unlock it.

## Metrics

| Metric | Definition |
| --- | --- |
| Members over time | Unique NFT holders after each mint/transfer/burn, plus the count at the range start and latest ledger. |
| Active voters / eligible | Unique `vote_cast` addresses in the selected range, divided by unique current roster holders. Turnout is shown as a percentage. |
| Proposal pass rate | Closed proposals in range that succeeded, queued, or executed, divided by those plus defeated and expired. Canceled, pending, and active proposals are excluded. |
| Median time-to-first-vote | Median of `first vote ledger − vote snapshot` for proposals in range that received at least one vote. |

Date ranges are **7d**, **30d**, and **all**. Windows convert days to ledgers
with the same ~5s close assumption used elsewhere in the app. Ledger numbers
remain authoritative.

CSV export downloads the underlying series: membership points, votes,
proposals, and a summary row for the active range.

## Freshness and partial history

The panel labels the latest ledger and the time the snapshot was computed.
Caveats appear when:

- the roster query hits the existing token cap
- RPC retention clamps the Governor or NFT start ledger
- event pagination stops at the v1 page cap (20 pages)
- proposal state reads are capped at 50
- mint/transfer history is missing, so members over time falls back to the current roster snapshot
- eligible voters are the **current** roster, not a per-proposal historical snapshot

Empty communities show zeros and next-step links to invite (`?invite=1`) and
membership claim/mint (`/community?community=<id>`).

## v1 limits

Aggregation runs in the browser. There is no cross-community ranking, no
third-party pixel, and no warehouse. Client-side scans are enough for early
communities and are not a substitute for a future indexer.
