/**
 * Security Rule Payload Spec Verification (Dirty Dozen)
 * Run against the Firebase Local Emulator with @firebase/rules-unit-testing if installed locally.
 * Each case documents an attack vector blocked by firestore.rules.
 */
export const DIRTY_DOZEN_CASES = [
  { name: 'Unauthenticated account price tampering', path: '/accounts/nexz-x', op: 'update', expect: 'DENY' },
  { name: 'Email spoofing without email_verified', path: '/accounts/nexz-x', op: 'update', expect: 'DENY' },
  { name: 'Self-assigned admin role escalation', path: '/admins/attacker', op: 'create', expect: 'DENY' },
  { name: 'Shadow field injection on review', path: '/reviews/r1', op: 'create', expect: 'DENY' },
  { name: 'Hidden review read by non-admin', path: '/reviews/hidden1', op: 'get', expect: 'DENY' },
  { name: 'Order PII scraping by non-admin', path: '/orders', op: 'list', expect: 'DENY' },
  { name: 'Orphan order for non-existent account', path: '/orders/o1', op: 'create', expect: 'DENY' },
  { name: 'Spoofed client timestamp on review', path: '/reviews/r2', op: 'create', expect: 'DENY' },
  { name: 'Account media upload by non-admin', path: '/media/m1', op: 'create', expect: 'DENY' },
  { name: 'Non-image data URL upload to media', path: '/media/m2', op: 'create', expect: 'DENY' },
  { name: 'Oversized/invalid document ID poisoning', path: '/reviews/../evil', op: 'create', expect: 'DENY' },
  { name: 'Store rules modification by non-admin', path: '/settings/rules', op: 'update', expect: 'DENY' },
] as const;
