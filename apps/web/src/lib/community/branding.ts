import { resolveCommunityResourceUrl } from "./schema";

export type CommunityBranding = {
  coverImageUri: string | null;
  coverImageUrl: string | null;
  accentColor: string | null;
  accentTextColor: string | null;
};

const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;
const STORAGE_PREFIX = "stolla:community-branding:v1:";
const DARK_SHELL_BG = "#0b0f19";
const LIGHT_TEXT = "#ffffff";
const DARK_TEXT = "#0b0f19";
export const MIN_ACCENT_CONTRAST_RATIO = 4.5;

type Rgb = { r: number; g: number; b: number };

export function parseHexColor(hex: string): Rgb | null {
  const clean = hex.trim();
  if (!HEX_COLOR_PATTERN.test(clean)) return null;
  return {
    r: parseInt(clean.slice(1, 3), 16),
    g: parseInt(clean.slice(3, 5), 16),
    b: parseInt(clean.slice(5, 7), 16),
  };
}

function rgbToHex({ r, g, b }: Rgb): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return `#${[clamp(r), clamp(g), clamp(b)]
    .map((v) => v.toString(16).padStart(2, "0"))
    .join("")}`;
}

function linearizeChannel(channel: number): number {
  const srgb = channel / 255;
  return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(rgb: Rgb): number {
  return (
    0.2126 * linearizeChannel(rgb.r) +
    0.7152 * linearizeChannel(rgb.g) +
    0.0722 * linearizeChannel(rgb.b)
  );
}

export function contrastRatio(hexA: string, hexB: string): number | null {
  const a = parseHexColor(hexA);
  const b = parseHexColor(hexB);
  if (!a || !b) return null;
  const lumA = relativeLuminance(a);
  const lumB = relativeLuminance(b);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

export function pickReadableTextColor(accentHex: string): string {
  const whiteContrast = contrastRatio(accentHex, LIGHT_TEXT) ?? 0;
  const darkContrast = contrastRatio(accentHex, DARK_TEXT) ?? 0;
  return darkContrast >= whiteContrast ? DARK_TEXT : LIGHT_TEXT;
}

/**
 * Validates an owner-supplied accent hex color and ensures both button text
 * contrast and visibility against the dark Stolla shell background meet WCAG AA.
 */
export function resolveContrastSafeAccent(rawHex: string): {
  ok: true;
  accentColor: string;
  textColor: string;
  adjusted: boolean;
  notice: string | null;
} | {
  ok: false;
  error: string;
} {
  const clean = rawHex.trim().toLowerCase();
  const parsed = parseHexColor(clean);
  if (!parsed) {
    return { ok: false, error: "Accent color must be a 6-digit hex code like #6366f1." };
  }

  let candidate = clean;
  let adjusted = false;
  const shellContrast = contrastRatio(candidate, DARK_SHELL_BG) ?? 0;

  if (shellContrast < MIN_ACCENT_CONTRAST_RATIO) {
    // Lighten incrementally toward white until the accent has AA contrast on the dark shell.
    let rgb = { ...parsed };
    for (let step = 0; step < 20; step++) {
      rgb = {
        r: rgb.r + (255 - rgb.r) * 0.18,
        g: rgb.g + (255 - rgb.g) * 0.18,
        b: rgb.b + (255 - rgb.b) * 0.18,
      };
      const nextHex = rgbToHex(rgb);
      if ((contrastRatio(nextHex, DARK_SHELL_BG) ?? 0) >= MIN_ACCENT_CONTRAST_RATIO) {
        candidate = nextHex;
        adjusted = true;
        break;
      }
    }
    if (!adjusted) {
      return {
        ok: false,
        error: "Accent color has insufficient contrast against dark backgrounds.",
      };
    }
  }

  const textColor = pickReadableTextColor(candidate);
  const btnContrast = contrastRatio(candidate, textColor) ?? 0;
  if (btnContrast < MIN_ACCENT_CONTRAST_RATIO) {
    return {
      ok: false,
      error: "Accent color does not provide readable 4.5:1 button text contrast.",
    };
  }

  return {
    ok: true,
    accentColor: candidate,
    textColor,
    adjusted,
    notice: adjusted
      ? `Adjusted low-contrast accent ${clean} to ${candidate} to meet 4.5:1 readability.`
      : null,
  };
}

export function readCommunityBranding(communityId: string): CommunityBranding | null {
  if (typeof window === "undefined" || !communityId) return null;
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${communityId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CommunityBranding>;
    const coverUri = typeof parsed.coverImageUri === "string" ? parsed.coverImageUri : null;
    const coverUrl = coverUri ? resolveCommunityResourceUrl(coverUri) : null;
    const accent =
      typeof parsed.accentColor === "string" && parseHexColor(parsed.accentColor)
        ? parsed.accentColor
        : null;
    const accentText =
      accent && typeof parsed.accentTextColor === "string"
        ? parsed.accentTextColor
        : accent
          ? pickReadableTextColor(accent)
          : null;
    if (!coverUrl && !accent) return null;
    return {
      coverImageUri: coverUri,
      coverImageUrl: coverUrl,
      accentColor: accent,
      accentTextColor: accentText,
    };
  } catch {
    return null;
  }
}

export function saveCommunityBranding(
  communityId: string,
  branding: { coverImageUri?: string | null; accentColor?: string | null },
): CommunityBranding {
  const coverUri = branding.coverImageUri?.trim() || null;
  const coverUrl = coverUri ? resolveCommunityResourceUrl(coverUri) : null;
  if (coverUri && !coverUrl) {
    throw new Error("Cover image URI must use a safe ipfs:// or https:// URL.");
  }

  let accentColor: string | null = null;
  let accentTextColor: string | null = null;
  if (branding.accentColor?.trim()) {
    const resolved = resolveContrastSafeAccent(branding.accentColor);
    if (!resolved.ok) throw new Error(resolved.error);
    accentColor = resolved.accentColor;
    accentTextColor = resolved.textColor;
  }

  const next: CommunityBranding = {
    coverImageUri: coverUri,
    coverImageUrl: coverUrl,
    accentColor,
    accentTextColor,
  };

  if (typeof window !== "undefined") {
    if (!coverUrl && !accentColor) {
      window.localStorage.removeItem(`${STORAGE_PREFIX}${communityId}`);
    } else {
      window.localStorage.setItem(`${STORAGE_PREFIX}${communityId}`, JSON.stringify(next));
    }
  }
  return next;
}
