import { isSafeDiscussionUrl } from "@/lib/proposal-metadata";

export type CommunityFaqItem = {
  id: string;
  question: string;
  answer: string;
};

export type FaqRichSegment =
  | { type: "text"; value: string }
  | { type: "bold"; value: string }
  | { type: "code"; value: string }
  | { type: "link"; label: string; href: string };

export const FAQ_LIMITS = {
  maxItems: 12,
  question: 160,
  answer: 1_200,
} as const;

function faqStorageKey(communityId: string): string {
  return `stolla:community-faq:v1:${communityId}`;
}

/**
 * Strips raw HTML tags and unsafe URI schemes so user-authored FAQ text can
 * never inject HTML or scripts into detail views.
 */
export function sanitizeFaqText(input: string): string {
  return input
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?>[\s\S]*?<\/style>/gi, "")
    .replace(/<\/?[a-z][^>]*>/gi, "")
    .replace(/javascript:/gi, "")
    .replace(/\r\n/g, "\n")
    .trim();
}

/**
 * Parses a restricted inline markdown subset (**bold**, `code`, [label](https://...))
 * into typed React-renderable segments with zero HTML evaluation.
 */
export function parseFaqAnswerSegments(answer: string): FaqRichSegment[] {
  const clean = sanitizeFaqText(answer);
  if (!clean) return [];

  const segments: FaqRichSegment[] = [];
  const tokenPattern =
    /(\*\*[^*\n]+\*\*|`[^`\n]+`|\[[^\]\n]+\]\(https:\/\/[^)\s]+\))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenPattern.exec(clean)) !== null) {
    if (match.index > lastIndex) {
      segments.push({
        type: "text",
        value: clean.slice(lastIndex, match.index),
      });
    }
    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      segments.push({ type: "bold", value: token.slice(2, -2) });
    } else if (token.startsWith("`") && token.endsWith("`")) {
      segments.push({ type: "code", value: token.slice(1, -1) });
    } else if (token.startsWith("[")) {
      const splitIdx = token.indexOf("](");
      const label = token.slice(1, splitIdx);
      const href = token.slice(splitIdx + 2, -1);
      if (isSafeDiscussionUrl(href)) {
        segments.push({ type: "link", label, href });
      } else {
        segments.push({ type: "text", value: label });
      }
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < clean.length) {
    segments.push({ type: "text", value: clean.slice(lastIndex) });
  }

  return segments;
}

export function validateFaqDraft(
  question: string,
  answer: string,
): { ok: true; question: string; answer: string } | { ok: false; error: string } {
  const cleanQ = sanitizeFaqText(question);
  const cleanA = sanitizeFaqText(answer);
  if (!cleanQ) return { ok: false, error: "FAQ question is required." };
  if (cleanQ.length > FAQ_LIMITS.question) {
    return {
      ok: false,
      error: `Question must be ${FAQ_LIMITS.question} characters or fewer.`,
    };
  }
  if (!cleanA) return { ok: false, error: "FAQ answer is required." };
  if (cleanA.length > FAQ_LIMITS.answer) {
    return {
      ok: false,
      error: `Answer must be ${FAQ_LIMITS.answer} characters or fewer.`,
    };
  }
  return { ok: true, question: cleanQ, answer: cleanA };
}

export function readCommunityFaq(communityId: string): CommunityFaqItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(faqStorageKey(communityId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is CommunityFaqItem =>
          Boolean(item) &&
          typeof item === "object" &&
          typeof (item as CommunityFaqItem).id === "string" &&
          typeof (item as CommunityFaqItem).question === "string" &&
          typeof (item as CommunityFaqItem).answer === "string",
      )
      .map((item) => ({
        id: item.id,
        question: sanitizeFaqText(item.question),
        answer: sanitizeFaqText(item.answer),
      }))
      .filter((item) => Boolean(item.question && item.answer))
      .slice(0, FAQ_LIMITS.maxItems);
  } catch {
    return [];
  }
}

export function writeCommunityFaq(
  communityId: string,
  items: CommunityFaqItem[],
): void {
  if (typeof window === "undefined") return;
  if (items.length === 0) {
    window.localStorage.removeItem(faqStorageKey(communityId));
    return;
  }
  window.localStorage.setItem(
    faqStorageKey(communityId),
    JSON.stringify(items.slice(0, FAQ_LIMITS.maxItems)),
  );
}

export function addCommunityFaqItem(
  communityId: string,
  question: string,
  answer: string,
): CommunityFaqItem[] {
  const existing = readCommunityFaq(communityId);
  if (existing.length >= FAQ_LIMITS.maxItems) {
    throw new Error(`Maximum of ${FAQ_LIMITS.maxItems} FAQ items reached.`);
  }
  const validated = validateFaqDraft(question, answer);
  if (!validated.ok) throw new Error(validated.error);

  const next: CommunityFaqItem[] = [
    ...existing,
    {
      id: `faq-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      question: validated.question,
      answer: validated.answer,
    },
  ];
  writeCommunityFaq(communityId, next);
  return next;
}

export function updateCommunityFaqItem(
  communityId: string,
  itemId: string,
  question: string,
  answer: string,
): CommunityFaqItem[] {
  const validated = validateFaqDraft(question, answer);
  if (!validated.ok) throw new Error(validated.error);

  const next = readCommunityFaq(communityId).map((item) =>
    item.id === itemId
      ? { ...item, question: validated.question, answer: validated.answer }
      : item,
  );
  writeCommunityFaq(communityId, next);
  return next;
}

export function deleteCommunityFaqItem(
  communityId: string,
  itemId: string,
): CommunityFaqItem[] {
  const next = readCommunityFaq(communityId).filter(
    (item) => item.id !== itemId,
  );
  writeCommunityFaq(communityId, next);
  return next;
}
