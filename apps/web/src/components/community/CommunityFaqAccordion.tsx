"use client";

import { useState } from "react";
import {
  parseFaqAnswerSegments,
  readCommunityFaq,
  type CommunityFaqItem,
} from "@/lib/community/faq";

export function CommunityFaqAccordion({
  communityId,
  initialItems,
}: {
  communityId: string;
  initialItems?: CommunityFaqItem[];
}) {
  const items = initialItems ?? readCommunityFaq(communityId);
  const [openIds, setOpenIds] = useState<Record<string, boolean>>({});

  if (items.length === 0) {
    return null;
  }

  function toggleItem(id: string) {
    setOpenIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  return (
    <section
      aria-labelledby="community-faq-heading"
      className="mt-6 rounded-xl border border-slate-800 bg-[#151b2b] p-4 sm:p-6"
    >
      <h2 id="community-faq-heading" className="font-semibold text-slate-100">
        Frequently asked questions
      </h2>
      <div className="mt-4 divide-y divide-slate-800 border-y border-slate-800">
        {items.map((item) => {
          const isOpen = Boolean(openIds[item.id]);
          const panelId = `faq-panel-${item.id}`;
          const triggerId = `faq-trigger-${item.id}`;
          const segments = parseFaqAnswerSegments(item.answer);

          return (
            <div key={item.id} className="py-3">
              <h3>
                <button
                  id={triggerId}
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                  onClick={() => toggleItem(item.id)}
                  className="flex w-full items-center justify-between gap-3 text-left text-sm font-medium text-slate-100 hover:text-indigo-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-300"
                >
                  <span>{item.question}</span>
                  <span aria-hidden="true" className="shrink-0 font-mono text-xs text-slate-400">
                    {isOpen ? "-" : "+"}
                  </span>
                </button>
              </h3>
              {isOpen && (
                <div
                  id={panelId}
                  role="region"
                  aria-labelledby={triggerId}
                  className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-slate-300"
                >
                  {segments.map((seg, idx) => {
                    if (seg.type === "bold") {
                      return (
                        <strong key={idx} className="font-semibold text-slate-100">
                          {seg.value}
                        </strong>
                      );
                    }
                    if (seg.type === "code") {
                      return (
                        <code
                          key={idx}
                          className="rounded bg-slate-900 px-1.5 py-0.5 font-mono text-xs text-slate-200"
                        >
                          {seg.value}
                        </code>
                      );
                    }
                    if (seg.type === "link") {
                      return (
                        <a
                          key={idx}
                          href={seg.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          referrerPolicy="no-referrer"
                          className="underline decoration-indigo-400/70 underline-offset-2 text-indigo-300 hover:text-indigo-200"
                        >
                          {seg.label}
                        </a>
                      );
                    }
                    return <span key={idx}>{seg.value}</span>;
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
