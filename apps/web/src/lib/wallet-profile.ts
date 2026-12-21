import { Buffer } from "buffer";
import { hash, Keypair, StrKey } from "@stellar/stellar-sdk";
import { activeNetwork } from "@/lib/stellar";
import { truncateEnd, truncateMiddle } from "@/lib/truncate";

export type WalletProfile = {
  displayName: string;
  bio: string;
  avatarUri: string;
};

type SignedProfile = {
  version: 1;
  address: string;
  network: string;
  profile: WalletProfile;
  updatedAt: number;
  signature: string;
};

export const MAX_DISPLAY_NAME = 40;
export const MAX_BIO = 160;
export const MAX_AVATAR_URI = 500;
export const PROFILE_CHANGED_EVENT = "stolla:wallet-profile-changed";
const STORAGE_PREFIX = "stolla:wallet-profile:v1:";

export const emptyWalletProfile: WalletProfile = { displayName: "", bio: "", avatarUri: "" };

export function validateWalletProfile(input: WalletProfile): WalletProfile {
  const profile = {
    displayName: input.displayName.trim().replace(/\s+/g, " "),
    bio: input.bio.trim(),
    avatarUri: input.avatarUri.trim(),
  };
  if (profile.displayName.length > MAX_DISPLAY_NAME || /[\x00-\x1f\x7f]/.test(profile.displayName)) {
    throw new Error(`Display name must be at most ${MAX_DISPLAY_NAME} characters and contain no control characters.`);
  }
  if (profile.bio.length > MAX_BIO || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(profile.bio)) {
    throw new Error(`Bio must be at most ${MAX_BIO} characters and contain no control characters.`);
  }
  if (profile.avatarUri.length > MAX_AVATAR_URI ||
    (profile.avatarUri && !/^https:\/\/[^\s]+$/.test(profile.avatarUri) &&
      !/^ipfs:\/\/[a-zA-Z0-9]+(?:\/[^\s]*)?$/.test(profile.avatarUri))) {
    throw new Error("Avatar URI must be an HTTPS or IPFS URI of at most 500 characters.");
  }
  return profile;
}

export function walletProfileLabel(address: string, profile: WalletProfile | null, max = 24): string {
  return profile?.displayName ? truncateEnd(profile.displayName, max) : truncateMiddle(address, 8, 6);
}

function storageKey(address: string): string {
  return `${STORAGE_PREFIX}${activeNetwork.id}:${address}`;
}

function signedText(record: Omit<SignedProfile, "signature">): string {
  return `Stolla wallet profile\n${JSON.stringify(record)}`;
}

/** Freighter signs arbitrary messages using SEP-53's prefix and SHA-256 digest. */
function messageDigest(message: string): Buffer {
  return hash(Buffer.from(`Stellar Signed Message:\n${message}`, "utf8"));
}

function isProfile(value: unknown): value is WalletProfile {
  return Boolean(value && typeof value === "object" &&
    typeof (value as WalletProfile).displayName === "string" &&
    typeof (value as WalletProfile).bio === "string" &&
    typeof (value as WalletProfile).avatarUri === "string");
}

/** Invalid, tampered, or unavailable device records are treated as unset. */
export function loadWalletProfile(address: string): WalletProfile | null {
  if (!StrKey.isValidEd25519PublicKey(address) || typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(storageKey(address));
    if (!raw) return null;
    const record: SignedProfile = JSON.parse(raw);
    if (record.version !== 1 || record.address !== address ||
      record.network !== activeNetwork.networkPassphrase || !isProfile(record.profile) ||
      !Number.isSafeInteger(record.updatedAt) || typeof record.signature !== "string" ||
      JSON.stringify(validateWalletProfile(record.profile)) !== JSON.stringify(record.profile)) return null;
    const { signature, ...payload } = record;
    const bytes = Buffer.from(signature, "base64");
    if (bytes.length !== 64 || !Keypair.fromPublicKey(address).verify(messageDigest(signedText(payload)), bytes)) return null;
    return record.profile;
  } catch {
    return null;
  }
}

export async function saveWalletProfile(
  address: string,
  input: WalletProfile,
  signMessage: (message: string) => Promise<{ signedMessage: string; signerAddress?: string }>,
): Promise<WalletProfile> {
  if (!StrKey.isValidEd25519PublicKey(address)) throw new Error("Connect a valid Stellar wallet to edit a profile.");
  const profile = validateWalletProfile(input);
  const payload = {
    version: 1 as const,
    address,
    network: activeNetwork.networkPassphrase,
    profile,
    updatedAt: Date.now(),
  };
  const { signedMessage, signerAddress } = await signMessage(signedText(payload));
  const signature = Buffer.from(signedMessage, "base64");
  if (signerAddress !== address || signature.length !== 64 ||
    !Keypair.fromPublicKey(address).verify(messageDigest(signedText(payload)), signature)) {
    throw new Error("The wallet did not sign this profile for the connected address.");
  }
  window.localStorage.setItem(storageKey(address), JSON.stringify({ ...payload, signature: signedMessage }));
  window.dispatchEvent(new CustomEvent(PROFILE_CHANGED_EVENT, { detail: address }));
  return profile;
}
