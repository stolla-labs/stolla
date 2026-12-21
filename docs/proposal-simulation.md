# Proposal simulation before submission

The global and first community proposal forms validate metadata, then build a
Governor `propose` transaction through RPC simulation. This step never calls
the wallet signer or sends a transaction. Confirm uses the prepared transaction
shown in the preview; editing the draft or changing the account or Governor
invalidates that preview.

## Severity rules

- **Block:** Invalid draft metadata, malformed action vectors, RPC simulation
  failures, Governor contract errors, missing simulation resource data, and
  simulations that require ledger restoration leave Confirm disabled. The draft
  remains available for correction or retry.
- **Warn:** A successful simulation containing an unrecognized action shows its
  target, function and argument count with a warning. Confirm remains available
  because an unknown call can be intentional, but the interface does not label
  it as a safe transfer.
- **Success:** A valid simulation shows the ordered decoded effects and the
  estimated Soroban **resource fee** in XLM. The fee is an estimate and does
  not include any later network change or wallet charge.

The current create forms submit a proposer-targeted, empty-argument `noop` to
represent a signaling vote. It is displayed as a placeholder with no fund
movement.
