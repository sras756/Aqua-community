import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Phase 0 / Phase 5 Security Invariant Verification Suite
 * Verifies that firestore.rules contains all Eight Pillars guards,
 * Dirty Dozen protections, and covers every collection in firebase-blueprint.json.
 */
const rootDir = process.cwd();
const blueprint = JSON.parse(
  fs.readFileSync(path.join(rootDir, 'firebase-blueprint.json'), 'utf8'),
) as {
  entities: Record<string, unknown>;
  firestore: Record<string, unknown>;
};
const rules = fs.readFileSync(path.join(rootDir, 'firestore.rules'), 'utf8');

// 1. Default deny catch-all must appear first
assert(
  rules.includes('match /{document=**} {\n      allow read, write: if false;\n    }'),
  'Global default-deny catch-all rule missing',
);

// 2. Verified email & anti-spoofing admin checks
assert(
  rules.includes('request.auth.token.email_verified == true'),
  'Email verification gate missing',
);
assert(
  rules.includes("request.auth.token.email == 'srasmarkhor7289@gmail.com' && request.auth.token.email_verified == true"),
  'Bootstrapped admin check must enforce email_verified == true',
);

// 3. Path variable ID poisoning guard
assert(
  rules.includes("id.matches('^[a-zA-Z0-9_\\\\-]+$')"),
  'isValidId regex guard missing',
);

// 4. Temporal integrity (request.time)
assert(
  rules.includes('request.time'),
  'Server timestamp enforcement missing',
);

// 5. Every collection path in firebase-blueprint.json must have a match block in firestore.rules
for (const collectionPath of Object.keys(blueprint.firestore)) {
  const normalized = collectionPath.replace(/^\//, '');
  const segments = normalized.split('/');
  const leafCollection = segments[segments.length - 2];
  assert(
    rules.includes(`match /${leafCollection}/`),
    `Missing match block in firestore.rules for blueprint path ${collectionPath}`,
  );
}

// 6. Automated post-ban enforcement & monotonic anti-tamper guards
assert(
  rules.includes('function isAllowedToPost()'),
  'isAllowedToPost() helper missing from firestore.rules',
);
assert(
  rules.includes('isNotSuspended() && isAllowedToPost()'),
  'Post creation must enforce isAllowedToPost()',
);
assert(
  rules.includes('incoming().policyStrikes >= existing().policyStrikes'),
  'Monotonic policyStrikes guard missing from /users/{uid} update rule',
);

// 7. Verified creator badge admin-only & post anti-spoofing guards
assert(
  rules.includes("'isVerifiedCreator'") && rules.includes("'roleFlair'"),
  'Verified creator and roleFlair schema fields missing from firestore.rules',
);
assert(
  rules.includes("(!('isVerifiedCreator' in incoming()) || incoming().isVerifiedCreator == false || isAdmin())"),
  'Non-admin verified creator self-assignment guard missing on /users/{uid} create',
);
assert(
  rules.includes("get(/databases/$(database)/documents/users/$(request.auth.uid)).data.isVerifiedCreator == true"),
  'Post authorVerifiedCreator anti-spoofing guard missing on /posts/{postId} create',
);

// 8. Newsletter PII isolation & manga chapter ownership guards
assert(
  rules.includes("subscriptionId == 'sub_' + request.auth.uid"),
  'Newsletter subscription PII ownership guard missing',
);
assert(
  rules.includes('get(/databases/$(database)/documents/mangaSeries/$(incoming().seriesId)).data.authorUid == request.auth.uid'),
  'Manga chapter series ownership guard missing',
);

console.log('All Dirty Dozen structural invariants and blueprint coverage checks passed.');
