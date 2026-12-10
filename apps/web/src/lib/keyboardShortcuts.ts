export interface GovernanceShortcut {
  id: string;
  keys: string[];
  label: string;
  description: string;
  announcement: string;
}

export const GOVERNANCE_SHORTCUTS: GovernanceShortcut[] = [
  {
    id: "go-communities",
    keys: ["g", "c"],
    label: "g then c",
    description: "Go to Communities",
    announcement: "Navigating to Communities",
  },
  {
    id: "go-activity",
    keys: ["g", "a"],
    label: "g then a",
    description: "Go to Your Activity",
    announcement: "Navigating to Your Activity",
  },
  {
    id: "go-proposals",
    keys: ["g", "p"],
    label: "g then p",
    description: "Go to Proposals",
    announcement: "Navigating to Proposals",
  },
  {
    id: "focus-vote",
    keys: ["v"],
    label: "v",
    description: "Focus vote actions",
    announcement: "Focused vote actions",
  },
  {
    id: "toggle-help",
    keys: ["?"],
    label: "?",
    description: "Open or close keyboard shortcuts",
    announcement: "Toggled keyboard shortcuts cheat sheet",
  },
  {
    id: "close-help",
    keys: ["Escape"],
    label: "Esc",
    description: "Close keyboard shortcuts dialog",
    announcement: "Closed keyboard shortcuts cheat sheet",
  },
];

export type ShortcutTarget =
  | EventTarget
  | {
      tagName?: string;
      isContentEditable?: boolean;
      getAttribute?: (name: string) => string | null;
    }
  | null;

export function isEditableTarget(target: ShortcutTarget): boolean {
  if (!target || typeof target !== "object") return false;
  const el = target as {
    tagName?: string;
    isContentEditable?: boolean;
    getAttribute?: (name: string) => string | null;
  };
  const tag = (el.tagName || "").toUpperCase();
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
    return true;
  }
  if (el.isContentEditable) return true;
  if (typeof el.getAttribute === "function" && el.getAttribute("contenteditable") === "true") {
    return true;
  }
  return false;
}

export interface ShortcutHandlerDeps {
  onNavigate: (href: string, announcement: string) => void;
  onFocusVote: (announcement: string) => void;
  onToggleHelp: () => void;
  onCloseHelp: () => void;
  isHelpOpen: () => boolean;
  sequenceTimeoutMs?: number;
}

export function createShortcutHandler(deps: ShortcutHandlerDeps) {
  let pendingPrefix: string | null = null;
  let prefixTimer: ReturnType<typeof setTimeout> | null = null;
  const timeoutMs = deps.sequenceTimeoutMs ?? 1000;

  const clearPrefix = () => {
    pendingPrefix = null;
    if (prefixTimer !== null) {
      clearTimeout(prefixTimer);
      prefixTimer = null;
    }
  };

  const handleKeyDown = (event: {
    key: string;
    ctrlKey?: boolean;
    metaKey?: boolean;
    altKey?: boolean;
    target: ShortcutTarget;
    preventDefault?: () => void;
  }) => {
    if (event.ctrlKey || event.metaKey || event.altKey) {
      return false;
    }

    if (event.key === "Escape" && deps.isHelpOpen()) {
      clearPrefix();
      event.preventDefault?.();
      deps.onCloseHelp();
      return true;
    }

    if (isEditableTarget(event.target)) {
      clearPrefix();
      return false;
    }

    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;

    if (pendingPrefix === "g") {
      clearPrefix();
      if (key === "c") {
        event.preventDefault?.();
        deps.onNavigate("/communities", "Navigating to Communities");
        return true;
      }
      if (key === "a") {
        event.preventDefault?.();
        deps.onNavigate("/activity", "Navigating to Your Activity");
        return true;
      }
      if (key === "p") {
        event.preventDefault?.();
        deps.onNavigate("/proposals", "Navigating to Proposals");
        return true;
      }
      return false;
    }

    if (key === "g") {
      pendingPrefix = "g";
      prefixTimer = setTimeout(clearPrefix, timeoutMs);
      return false;
    }

    if (event.key === "?") {
      event.preventDefault?.();
      deps.onToggleHelp();
      return true;
    }

    if (key === "v") {
      event.preventDefault?.();
      deps.onFocusVote("Focused vote actions");
      return true;
    }

    return false;
  };

  return {
    handleKeyDown,
    dispose: clearPrefix,
  };
}
