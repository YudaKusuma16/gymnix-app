/**
 * Unified Gymnix Gradient Tokens
 * Note: Always fade colored glows to rgba(r, g, b, 0) instead of 'transparent' (rgba(0,0,0,0))
 * to prevent muddy dark banding on Android LinearGradient.
 */
export const GRADIENTS = {
  primaryCta: ['#D9384D', '#BE3144', '#962232'] as const,
  primaryCtaSoft: ['#D9384D', '#BE3144'] as const,
  cardGlow: [
    'rgba(190, 49, 68, 0.13)',
    'rgba(190, 49, 68, 0.03)',
    'rgba(190, 49, 68, 0)',
  ] as const,
  cardGlowSubtle: [
    'rgba(190, 49, 68, 0.09)',
    'rgba(190, 49, 68, 0.02)',
    'rgba(190, 49, 68, 0)',
  ] as const,
  heroBackdrop: ['#240A10', '#14070B', '#0A0A0D'] as const,
  heroScrim: [
    'rgba(18, 7, 10, 0.96)',
    'rgba(18, 7, 10, 0.76)',
    'rgba(18, 7, 10, 0.08)',
  ] as const,
  neutralAvatar: ['#222228', '#121216'] as const,
  imageScrim: [
    'rgba(10, 10, 13, 0.22)',
    'rgba(10, 10, 13, 0)',
    'rgba(10, 10, 13, 0.96)',
  ] as const,
} as const;
