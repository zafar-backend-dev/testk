/**
 * Declarative Security Rules Test Specification (Dirty Dozen Verification)
 * Run against Firebase Emulator Suite using @firebase/rules-unit-testing when configured locally:
 *   npm i -D @firebase/rules-unit-testing vitest
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  collection: string;
  operation: 'create' | 'update' | 'delete' | 'get' | 'list';
  actor: 'anonymous' | 'unverified_spoof' | 'customer' | 'other_customer';
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: readonly DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unauthenticated admin privilege escalation',
    collection: 'admins/evil_uid',
    operation: 'create',
    actor: 'anonymous',
    payload: {
      id: 'evil_uid',
      email: 'evil@example.com',
      displayName: 'Evil',
      roleId: 'role_super_admin',
      isOwner: true,
      status: 'active',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Spoofed owner email with email_verified=false',
    collection: 'audit_logs',
    operation: 'list',
    actor: 'unverified_spoof',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Shadow field injection on user creation',
    collection: 'users/cust_1',
    operation: 'create',
    actor: 'customer',
    payload: {
      id: 'cust_1',
      ownerId: 'cust_1',
      displayName: 'User',
      status: 'active',
      isAdmin: true,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Customer self-assigning wallet balance',
    collection: 'wallets/w_cust_1',
    operation: 'create',
    actor: 'customer',
    payload: {
      id: 'w_cust_1',
      ownerId: 'cust_1',
      currency: 'UZS',
      balance: 9999999,
      lockedBalance: 0,
      status: 'active',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'OwnerId hijacking on advertisement create',
    collection: 'advertisements/ad_hijack',
    operation: 'create',
    actor: 'customer',
    payload: {
      id: 'ad_hijack',
      ownerId: 'victim_uid',
      title: 'Hijacked Ad',
      bodyText: 'Attempting to write under another user UID.',
      budgetAmount: 50000,
      currency: 'UZS',
      status: 'draft',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Path ID poisoning (>128 chars)',
    collection: `channels/${'a'.repeat(200)}`,
    operation: 'create',
    actor: 'customer',
    payload: {
      id: 'a'.repeat(200),
      title: 'Spam',
      subscribers: 10,
      priceAmount: 1000,
      currency: 'UZS',
      status: 'active',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Client-forged createdAt timestamp',
    collection: 'advertisements/ad_time_spoof',
    operation: 'create',
    actor: 'customer',
    payload: {
      id: 'ad_time_spoof',
      ownerId: 'cust_1',
      title: 'Time Spoof Ad',
      bodyText: 'Testing timestamp forgery defense.',
      budgetAmount: 10000,
      currency: 'UZS',
      status: 'draft',
      createdAt: '2020-01-01T00:00:00.000Z',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Blanket PII list scrape on users collection',
    collection: 'users',
    operation: 'list',
    actor: 'other_customer',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Value poisoning on advertisement update (oversized title)',
    collection: 'advertisements/ad_1',
    operation: 'update',
    actor: 'customer',
    payload: {
      title: 'X'.repeat(500),
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Terminal state reopening on completed advertisement',
    collection: 'advertisements/ad_completed',
    operation: 'update',
    actor: 'customer',
    payload: {
      status: 'draft',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Unbounded mediaFileIds array (>10)',
    collection: 'advertisements/ad_bomb',
    operation: 'create',
    actor: 'customer',
    payload: {
      id: 'ad_bomb',
      ownerId: 'cust_1',
      title: 'Array Bomb',
      bodyText: 'Attempting oversized mediaFileIds list.',
      budgetAmount: 0,
      currency: 'UZS',
      mediaFileIds: Array.from({ length: 50 }, (_, i) => `file_${i}`),
      status: 'draft',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Customer deleting immutable audit log entry',
    collection: 'audit_logs/log_1',
    operation: 'delete',
    actor: 'customer',
    expected: 'PERMISSION_DENIED',
  },
];
