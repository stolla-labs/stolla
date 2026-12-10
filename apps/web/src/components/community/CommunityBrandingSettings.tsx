"use client";

import { useState } from "react";
import { AppButton } from "@/components/ui/AppButton";
import {
  readCommunityBranding,
  resolveContrastSafeAccent,
  saveCommunityBranding,
} from "@/lib/community/branding";
import {
  createIpfsPinClient,
  validateImageFile,
  type IpfsPinClient,
} from "@/lib/ipfs/pin";

export function CommunityBrandingSettings({
  communityId,
  allowed,
  pinClient,
}: {
  communityId: string;
  allowed: boolean;
  pinClient?: IpfsPinClient;
}) {
  const existing = readCommunityBranding(communityId);
  const [coverUri, setCoverUri] = useState<string>(existing?.coverImageUri ?? "");
  const [accentInput, setAccentInput] = useState<string>(
    existing?.accentColor ?? "",
  );
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  if (!allowed) return null;

  async function handleFileUpload(file: File | undefined) {
    if (!file) return;
    setError(null);
    setStatus(null);
    const validationError = validateImageFile(file);
    if (validationError) {
      setError(validationError);
      return;
    }
    setUploading(true);
    try {
      const client = pinClient ?? createIpfsPinClient();
      const pinned = await client.pinFile(file);
      setCoverUri(pinned.uri);
      setStatus(`Pinned cover image (${pinned.uri}). Save branding to apply.`);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Could not upload cover image.",
      );
    } finally {
      setUploading(false);
    }
  }

  function handleSave() {
    setError(null);
    setNotice(null);
    setStatus(null);
    let finalAccent: string | null = null;
    if (accentInput.trim()) {
      const check = resolveContrastSafeAccent(accentInput);
      if (!check.ok) {
        setError(check.error);
        return;
      }
      finalAccent = check.accentColor;
      if (check.notice) {
        setNotice(check.notice);
        setAccentInput(check.accentColor);
      }
    }
    try {
      saveCommunityBranding(communityId, {
        coverImageUri: coverUri || null,
        accentColor: finalAccent,
      });
      setStatus("Community branding updated.");
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Could not save branding.",
      );
    }
  }

  function handleReset() {
    saveCommunityBranding(communityId, {
      coverImageUri: null,
      accentColor: null,
    });
    setCoverUri("");
    setAccentInput("");
    setError(null);
    setNotice(null);
    setStatus("Branding reset to defaults.");
  }

  return (
    <section
      aria-labelledby="branding-settings-heading"
      className="mt-8 rounded-xl border border-slate-800 bg-[#151b2b] p-5"
    >
      <h2
        id="branding-settings-heading"
        className="text-lg font-semibold text-slate-100"
      >
        Cover image &amp; accent color
      </h2>
      <p className="mt-1 text-xs text-slate-400">
        Customize your community cover banner via IPFS and pick a WCAG AA contrast-safe CTA accent color.
      </p>

      <div className="mt-4 space-y-4">
        <div>
          <label
            htmlFor="branding-cover-file"
            className="block text-xs font-medium text-slate-300"
          >
            Cover image upload
          </label>
          <input
            id="branding-cover-file"
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            disabled={uploading}
            onChange={(e) => void handleFileUpload(e.target.files?.[0])}
            className="mt-1 block w-full text-xs text-slate-300 file:mr-3 file:rounded-lg file:border file:border-slate-700 file:bg-slate-800 file:px-3 file:py-1.5 file:text-xs file:text-slate-100"
          />
          {coverUri && (
            <p className="mt-1 break-all font-mono text-xs text-slate-400">
              Current URI: {coverUri}
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor="branding-accent-hex"
            className="block text-xs font-medium text-slate-300"
          >
            Accent color (hex #RRGGBB)
          </label>
          <div className="mt-1 flex items-center gap-2">
            <input
              id="branding-accent-hex"
              value={accentInput}
              onChange={(e) => {
                setAccentInput(e.target.value);
                setError(null);
                setNotice(null);
              }}
              placeholder="#818cf8"
              className="w-40 rounded-lg border border-slate-700 bg-[#0b0f19] px-3 py-2 font-mono text-sm text-slate-100"
            />
            {/^#[0-9a-fA-F]{6}$/.test(accentInput.trim()) && (
              <span
                aria-hidden="true"
                className="inline-block size-8 rounded-lg border border-slate-600"
                style={{ backgroundColor: accentInput.trim() }}
              />
            )}
          </div>
        </div>
      </div>

      {error && (
        <p role="alert" className="mt-3 text-xs text-rose-300">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="mt-3 text-xs text-amber-200">
          {notice}
        </p>
      )}
      {status && (
        <p role="status" className="mt-3 text-xs text-emerald-300">
          {status}
        </p>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        <AppButton
          type="button"
          tone="secondary"
          disabled={uploading}
          onClick={handleSave}
        >
          {uploading ? "Uploading…" : "Save branding"}
        </AppButton>
        <AppButton type="button" tone="secondary" onClick={handleReset}>
          Reset branding
        </AppButton>
      </div>
    </section>
  );
}
