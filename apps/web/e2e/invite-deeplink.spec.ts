/**
 * Covers issue #642: invite deep-link landing path.
 *
 * Invite links are plain `?invite=1` URLs (see `src/lib/community/invite.ts`);
 * they carry no signature and no expiry, and they never grant or trigger
 * anything on their own. These specs run against the injected registry
 * fixtures and the mocked wallet bridge, so they need no live network,
 * Friendbot, or wallet signature.
 */
import { expect, test } from "@playwright/test";
import {
  ALPHA_ID,
  BETA_ID,
  TESTNET_PASSPHRASE,
  WALLET_ADDRESS,
  installPublicFixtures,
} from "./fixtures";

const UNKNOWN_ID = "dd".repeat(32);

test.beforeEach(async ({ page }) => {
  await installPublicFixtures(page);
});

test("valid invite lands on the intended community with invite context", async ({
  page,
}) => {
  await page.goto(`/communities/${ALPHA_ID}?invite=1`);

  await expect(page).toHaveURL(`/communities/${ALPHA_ID}?invite=1`);
  await expect(page.getByRole("heading", { name: "Alpha Builders" })).toBeVisible();
  await expect(page.getByText(ALPHA_ID, { exact: true })).toBeVisible();

  const banner = page.getByRole("status", { name: "Community invite" });
  await expect(banner).toContainText("You've been invited to Alpha Builders");
  await expect(banner).not.toContainText("Beta Citizens");
  await expect(
    banner.getByRole("button", { name: "Connect wallet" }),
  ).toBeVisible();
});

test("invite for a second community does not show the first community", async ({
  page,
}) => {
  await page.goto(`/communities/${BETA_ID}?invite=1`);

  await expect(page.getByRole("heading", { name: "Beta Citizens" })).toBeVisible();
  await expect(
    page.getByRole("status", { name: "Community invite" }),
  ).toContainText("You've been invited to Beta Citizens");
  await expect(page.getByText("Alpha Builders")).toHaveCount(0);
});

test("invite banner reflects a connected mocked wallet and never submits", async ({
  page,
}) => {
  await page.addInitScript(
    ({ wallet, passphrase }) => {
      window.__STOLLA_E2E__!.wallet = {
        address: wallet,
        networkPassphrase: passphrase,
        rejected: false,
      };
    },
    { wallet: WALLET_ADDRESS, passphrase: TESTNET_PASSPHRASE },
  );
  await page.goto(`/communities/${ALPHA_ID}?invite=1`);

  const banner = page.getByRole("status", { name: "Community invite" });
  await expect(banner).toContainText("You've been invited to Alpha Builders");
  await expect(banner).toContainText("Your wallet is connected");
  await expect(banner.getByRole("button", { name: "Connect wallet" })).toHaveCount(0);

  const diagnostics = await page.evaluate(() => window.__STOLLA_E2E__?.diagnostics);
  expect(diagnostics?.submissions).toBe(0);
  expect(diagnostics?.invocations).toHaveLength(0);
});

test("dismissing the banner keeps the community and the invite URL", async ({
  page,
}) => {
  await page.goto(`/communities/${ALPHA_ID}?invite=1`);
  const banner = page.getByRole("status", { name: "Community invite" });
  await expect(banner).toBeVisible();

  await banner.getByRole("button", { name: "Dismiss invite banner" }).click();

  await expect(banner).toHaveCount(0);
  await expect(page).toHaveURL(`/communities/${ALPHA_ID}?invite=1`);
  await expect(page.getByRole("heading", { name: "Alpha Builders" })).toBeVisible();
});

for (const search of ["", "?invite=0", "?invite=true", "?invite=expired-token"]) {
  test(`non-matching invite flag "${search || "(none)"}" shows no invite context and does not submit`, async ({
    page,
  }) => {
    await page.goto(`/communities/${ALPHA_ID}${search}`);

    await expect(page.getByRole("heading", { name: "Alpha Builders" })).toBeVisible();
    await expect(page.getByRole("status", { name: "Community invite" })).toHaveCount(0);

    const diagnostics = await page.evaluate(() => window.__STOLLA_E2E__?.diagnostics);
    expect(diagnostics?.submissions).toBe(0);
  });
}

test("invite for an unknown community shows recovery copy and does not submit", async ({
  page,
}) => {
  await page.goto(`/communities/${UNKNOWN_ID}?invite=1`);

  await expect(
    page.getByRole("heading", { name: "Community not found" }),
  ).toBeVisible();
  await expect(
    page.getByText("This ID is malformed or is not present in the canonical registry."),
  ).toBeVisible();
  await expect(page.getByText(/You've been invited/)).toHaveCount(0);

  const diagnostics = await page.evaluate(() => window.__STOLLA_E2E__?.diagnostics);
  expect(diagnostics?.submissions).toBe(0);

  await page.getByRole("link", { name: "Browse communities" }).click();
  await expect(page).toHaveURL("/communities");
});

test("invite for a malformed community id shows recovery copy", async ({ page }) => {
  await page.goto("/communities/not-a-community-id?invite=1");

  await expect(
    page.getByRole("heading", { name: "Community not found" }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Browse communities" })).toBeVisible();
  await expect(page.getByText(/You've been invited/)).toHaveCount(0);
});
