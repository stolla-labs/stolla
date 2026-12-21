// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { Buffer } from "buffer";
import { hash, Keypair } from "@stellar/stellar-sdk";
import {
  emptyWalletProfile,
  loadWalletProfile,
  saveWalletProfile,
  validateWalletProfile,
  walletProfileLabel,
} from "./wallet-profile";

describe("wallet profile", () => {
  const owner = Keypair.random();
  const other = Keypair.random();
  const digest = (message: string) => hash(Buffer.from(`Stellar Signed Message:\n${message}`));
  const sign = async (message: string) => ({
    signedMessage: owner.sign(digest(message)).toString("base64"),
    signerAddress: owner.publicKey(),
  });

  beforeEach(() => {
    localStorage.clear();
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: { localStorage, dispatchEvent: () => true },
    });
  });

  it("saves, loads, and clears a signed profile for its wallet", async () => {
    const address = owner.publicKey();
    const profile = { displayName: "  Ada   Stellar  ", bio: "Builder", avatarUri: "https://example.com/avatar.png" };
    expect(await saveWalletProfile(address, profile, sign)).toEqual({ ...profile, displayName: "Ada Stellar" });
    expect(loadWalletProfile(address)?.displayName).toBe("Ada Stellar");
    expect(loadWalletProfile(other.publicKey())).toBeNull();
    expect(walletProfileLabel(address, loadWalletProfile(address))).toBe("Ada Stellar");
    await saveWalletProfile(address, emptyWalletProfile, sign);
    expect(loadWalletProfile(address)).toEqual(emptyWalletProfile);
    expect(walletProfileLabel(address, loadWalletProfile(address))).toBe(`${address.slice(0, 8)}…${address.slice(-6)}`);
  });

  it("rejects another signer and tampered local records", async () => {
    const address = owner.publicKey();
    await expect(saveWalletProfile(address, { ...emptyWalletProfile, displayName: "Impostor" }, async (message) => ({
      signedMessage: other.sign(digest(message)).toString("base64"),
      signerAddress: other.publicKey(),
    }))).rejects.toThrow();
    expect(loadWalletProfile(address)).toBeNull();

    await saveWalletProfile(address, { ...emptyWalletProfile, displayName: "Ada" }, sign);
    const key = localStorage.key(0)!;
    const stored = JSON.parse(localStorage.getItem(key)!);
    stored.profile.displayName = "Mallory";
    localStorage.setItem(key, JSON.stringify(stored));
    expect(loadWalletProfile(address)).toBeNull();
  });

  it("validates display length and avatar URI", () => {
    expect(() => validateWalletProfile({ ...emptyWalletProfile, displayName: "x".repeat(41) })).toThrow(/Display name/);
    expect(() => validateWalletProfile({ ...emptyWalletProfile, avatarUri: "javascript:alert(1)" })).toThrow(/Avatar URI/);
    expect(validateWalletProfile({ ...emptyWalletProfile, avatarUri: "ipfs://bafy123/avatar.png" }).avatarUri).toBe("ipfs://bafy123/avatar.png");
    expect(walletProfileLabel(owner.publicKey(), { ...emptyWalletProfile, displayName: "x".repeat(30) }, 12)).toBe("x".repeat(12) + "…");
  });
});
