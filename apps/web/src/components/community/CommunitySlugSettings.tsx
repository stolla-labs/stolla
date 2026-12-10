"use client";

import { useState } from "react";
import { AppButton } from "@/components/ui/AppButton";
import {
  canonicalCommunityPath,
  getCommunitySlug,
  normalizeSlugInput,
  setCommunitySlug,
  validateCommunitySlug,
} from "@/lib/community/slugs";

export function CommunitySlugSettings({
  communityId,
  allowed,
}: {
  communityId: string;
  allowed: boolean;
}) {
  const [savedSlug, setSavedSlug] = useState<string | null>(() =>
    getCommunitySlug(communityId),
  );
  const [slugInput, setSlugInput] = useState<string>(() => savedSlug ?? "");
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  if (!allowed) return null;

  const normalizedPreview = normalizeSlugInput(slugInput);
  const liveValidationError = slugInput ? validateCommunitySlug(slugInput) : null;

  function handleSave() {
    setError(null);
    setStatus(null);
    try {
      const next = setCommunitySlug(communityId, slugInput);
      setSavedSlug(next);
      setSlugInput(next);
      setStatus(`Canonical URL set to ${canonicalCommunityPath(communityId, next)}.`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not save slug.");
    }
  }

  return (
    <section
      aria-labelledby="slug-settings-heading"
      className="mt-8 rounded-xl border border-slate-800 bg-[#151b2b] p-5"
    >
      <h2 id="slug-settings-heading" className="text-lg font-semibold text-slate-100">
        Canonical community slug
      </h2>
      <p className="mt-1 text-xs text-slate-400">
        Set a short readable URL under <code className="font-mono text-slate-300">/c/your-slug</code>. Existing contract-ID links continue to work.
      </p>

      <label
        htmlFor="community-slug-input"
        className="mt-4 block text-xs font-medium text-slate-300"
      >
        Slug
      </label>
      <input
        id="community-slug-input"
        value={slugInput}
        onChange={(e) => {
          setSlugInput(e.target.value);
          setError(null);
          setStatus(null);
        }}
        placeholder="alpha-builders"
        className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0b0f19] px-3 py-2 font-mono text-sm text-slate-100"
      />
      <p className="mt-1.5 text-xs text-slate-400">
        Preview:{" "}
        <code className="font-mono text-indigo-300">
          /c/{normalizedPreview || "your-slug"}
        </code>
      </p>

      {(error || liveValidationError) && (
        <p role="alert" className="mt-2 text-xs text-rose-300">
          {error ?? liveValidationError}
        </p>
      )}
      {status && (
        <p role="status" className="mt-2 text-xs text-emerald-300">
          {status}
        </p>
      )}

      <AppButton type="button" tone="secondary" className="mt-4" onClick={handleSave}>
        {savedSlug ? "Update slug" : "Save slug"}
      </AppButton>
    </section>
  );
}
