"use client";

import { useState } from "react";
import { AppButton } from "@/components/ui/AppButton";
import {
  FAQ_LIMITS,
  addCommunityFaqItem,
  deleteCommunityFaqItem,
  readCommunityFaq,
  updateCommunityFaqItem,
  type CommunityFaqItem,
} from "@/lib/community/faq";

export function CommunityFaqSettings({
  communityId,
  allowed,
}: {
  communityId: string;
  allowed: boolean;
}) {
  const [items, setItems] = useState<CommunityFaqItem[]>(() =>
    readCommunityFaq(communityId),
  );
  const [editingId, setEditingId] = useState<string | null>(null);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  if (!allowed) return null;

  function resetForm() {
    setEditingId(null);
    setQuestion("");
    setAnswer("");
  }

  function handleSubmit() {
    setError(null);
    setStatus(null);
    try {
      const next = editingId
        ? updateCommunityFaqItem(communityId, editingId, question, answer)
        : addCommunityFaqItem(communityId, question, answer);
      setItems(next);
      setStatus(editingId ? "FAQ item updated." : "FAQ item added.");
      resetForm();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not save FAQ item.");
    }
  }

  function handleStartEdit(item: CommunityFaqItem) {
    setEditingId(item.id);
    setQuestion(item.question);
    setAnswer(item.answer);
    setError(null);
    setStatus(null);
  }

  function handleDelete(id: string) {
    setItems(deleteCommunityFaqItem(communityId, id));
    if (editingId === id) resetForm();
    setError(null);
    setStatus("FAQ item removed.");
  }

  return (
    <section
      aria-labelledby="faq-settings-heading"
      className="mt-8 rounded-xl border border-slate-800 bg-[#151b2b] p-5"
    >
      <h2 id="faq-settings-heading" className="text-lg font-semibold text-slate-100">
        Community FAQ
      </h2>
      <p className="mt-1 text-xs text-slate-400">
        Publish answers shown to visitors on the community page. Supports plain text,{" "}
        <code className="font-mono text-slate-300">**bold**</code>,{" "}
        <code className="font-mono text-slate-300">`code`</code>, and HTTPS links. Raw HTML is stripped automatically.
      </p>

      <label
        htmlFor="faq-question-input"
        className="mt-4 block text-xs font-medium text-slate-300"
      >
        Question
      </label>
      <input
        id="faq-question-input"
        value={question}
        maxLength={FAQ_LIMITS.question}
        onChange={(e) => setQuestion(e.target.value)}
        placeholder="How do I claim membership voting power?"
        className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0b0f19] px-3 py-2 text-sm text-slate-100"
      />

      <label
        htmlFor="faq-answer-input"
        className="mt-3 block text-xs font-medium text-slate-300"
      >
        Answer
      </label>
      <textarea
        id="faq-answer-input"
        rows={3}
        value={answer}
        maxLength={FAQ_LIMITS.answer}
        onChange={(e) => setAnswer(e.target.value)}
        placeholder="Mint a membership NFT on the community page and click **Self-delegate**."
        className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0b0f19] px-3 py-2 text-sm text-slate-100"
      />

      {error && (
        <p role="alert" className="mt-3 text-xs text-rose-300">
          {error}
        </p>
      )}
      {status && (
        <p role="status" className="mt-3 text-xs text-emerald-300">
          {status}
        </p>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        <AppButton type="button" tone="secondary" onClick={handleSubmit}>
          {editingId ? "Update FAQ item" : "Add FAQ item"}
        </AppButton>
        {editingId && (
          <AppButton type="button" tone="secondary" onClick={resetForm}>
            Cancel edit
          </AppButton>
        )}
      </div>

      {items.length > 0 && (
        <ul className="mt-5 space-y-2 border-t border-slate-800 pt-4">
          {items.map((item) => (
            <li
              key={item.id}
              className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-slate-800 bg-[#0b0f19] p-3 text-xs"
            >
              <div className="min-w-0 flex-1">
                <p className="font-medium text-slate-200">{item.question}</p>
                <p className="mt-1 line-clamp-2 text-slate-400">{item.answer}</p>
              </div>
              <div className="flex shrink-0 gap-2">
                <button
                  type="button"
                  onClick={() => handleStartEdit(item)}
                  aria-label={`Edit FAQ ${item.question}`}
                  className="rounded border border-slate-700 px-2 py-1 text-xs text-slate-200 hover:bg-slate-800"
                >
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(item.id)}
                  aria-label={`Delete FAQ ${item.question}`}
                  className="rounded border border-rose-800/60 px-2 py-1 text-xs text-rose-300 hover:bg-rose-950/40"
                >
                  Delete
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
