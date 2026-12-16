# Aqua Community — Security Specification (Phase 0)

## 1. Data Invariants

1. **Identity Integrity**: Every document created by a user (`posts`, `comments`, `projects`, `watchlists`, `votes`, `pollVotes`, `postReactions`, `bookmarks`, `follows`, `blocks`, `reports`, `supportTickets`, `notifications`) MUST bind its author/owner field (`authorUid`, `ownerUid`, `userUid`, `uid`, `reporterUid`, `followerUid`, `blockerUid`, `actorUid`) strictly to `request.auth.uid` and require `request.auth.token.email_verified == true`.
2. **PII Isolation**: Email addresses, privacy settings, and notification preferences are stored exclusively in `/usersPrivate/{uid}` and NEVER in `/users/{uid}`. Only the account owner (`request.auth.uid == uid`) or a verified platform admin can read `/usersPrivate/{uid}`.
3. **Admin Privilege Integrity**: Users cannot self-assign `role: 'admin'` or create `/admins/{uid}` markers. Platform admin status is strictly verified either by an existing `/admins/{uid}` document or `request.auth.token.email == 'srasmarkhor7289@gmail.com' && request.auth.token.email_verified == true`.
4. **Community & Thread Consistency**:
   - Posts cannot be created without an existing parent `/communities/{slug}` document, and banned community members cannot post.
   - Comments cannot be created without an existing parent `/posts/{postId}` document.
   - Community moderation updates (`approvalStatus`, `isPinned`, `isLocked`, community settings, member roles/bans) require an active `owner` or `moderator` record in `/communityMembers/{slug}_{uid}` or admin status.
5. **Messaging Confidentiality**: Conversations and `/conversations/{conversationId}/messages/{messageId}` are strictly restricted to UIDs listed in the conversation's bounded `participantUids` (`size() <= 50`).
6. **Temporal & Schema Integrity**: All `createdAt` / `updatedAt` fields MUST equal `request.time` on write, `createdAt` and owner/parent IDs are immutable after creation, all strings/arrays enforce explicit `.size()` bounds, and all document IDs match `^[a-zA-Z0-9_\-]+$`.
7. **Automated Policy & Post-Ban Enforcement**: Users flagged by the automated policy system receive temporary (`postBanUntil`) or permanent (`postBanPermanent`) restrictions on `/posts/{postId}` creation (`isAllowedToPost()`), cannot monotonically downgrade strikes or prematurely clear active bans on `/users/{uid}`, and retain full read/comment/vote/DM access across the platform.
8. **Verified Creator Badge & Role Flair Integrity**: Users may edit their own `roleFlair` (`<= 32` chars) on `/users/{uid}`, but ONLY verified platform admins may set or revoke `isVerifiedCreator` and `verifiedCreatorLabel`. Creating a `/posts/{postId}` document with `authorVerifiedCreator: true` MUST verify that `/users/{request.auth.uid}` already holds `isVerifiedCreator == true`.
9. **Curated Collections & Manga Publishing Isolation**: Private `/collections/{collectionId}` and `/collectionItems/{itemId}`, draft `/mangaChapters/{chapterId}`, and private `/mangaBookmarks/{bookmarkId}` / `/mangaProgress/{progressId}` are strictly scoped to their owners (`ownerUid` / `authorUid` / `uid`). Chapter creation requires verified creator status on the parent `/mangaSeries/{seriesId}`.
10. **Newsletter PII Isolation**: `/newsletterSubscriptions/{subscriptionId}` stores user email addresses and MUST be strictly keyed as `sub_{uid}` and readable/writable only by the owning user (`uid == request.auth.uid`) or a verified platform admin.

---

## 2. The "Dirty Dozen" Adversarial Payloads

| # | Attack Vector | Target Path | Expected Result |
|---|---|---|---|
| 1 | Unauthenticated write (`auth == null`) | `/posts/post_1` | `PERMISSION_DENIED` |
| 2 | Email spoofing (`email: srasmarkhor7289@gmail.com`, `email_verified: false`) | `/announcements/ann_1` | `PERMISSION_DENIED` |
| 3 | Shadow field privilege escalation (`role: 'admin'` on `/users/{uid}` create) | `/users/attacker_uid` | `PERMISSION_DENIED` |
| 4 | Ghost field injection (`extraAdminFlag: true` on post create) | `/posts/post_ghost` | `PERMISSION_DENIED` |
| 5 | Resource / ID poisoning (1.5KB string document ID) | `/posts/aaaa...` (>128 chars) | `PERMISSION_DENIED` |
| 6 | Client-supplied timestamp forgery (`createdAt` != `request.time`) | `/comments/com_1` | `PERMISSION_DENIED` |
| 7 | Cross-user PII read on `/usersPrivate/{victimUid}` | `/usersPrivate/victim_uid` | `PERMISSION_DENIED` |
| 8 | Cross-user bookmark / block scraping (`list` without owner filter) | `/bookmarks` | `PERMISSION_DENIED` |
| 9 | Self-promotion to community `owner` via `communityMembers` update | `/communityMembers/anime_attacker` | `PERMISSION_DENIED` |
| 10 | Non-participant reading or writing chat messages | `/conversations/conv_1/messages/msg_1` | `PERMISSION_DENIED` |
| 11 | Orphaned post referencing non-existent community | `/posts/post_orphan` | `PERMISSION_DENIED` |
| 12 | Immutable field mutation (`authorUid` changed on post update) | `/posts/post_1` | `PERMISSION_DENIED` |
| 13 | Post-banned user attempting `/posts/{postId}` create or clearing active `postBanUntil` | `/posts/post_banned` | `PERMISSION_DENIED` |
| 14 | Non-admin self-assigning `isVerifiedCreator: true` or spoofing `authorVerifiedCreator: true` | `/users/attacker_uid`, `/posts/post_spoof` | `PERMISSION_DENIED` |
| 15 | Cross-user PII read or hijack on `/newsletterSubscriptions/sub_{victimUid}` | `/newsletterSubscriptions/sub_victim` | `PERMISSION_DENIED` |
| 16 | Unauthorized chapter injection onto another creator's `/mangaSeries/{seriesId}` | `/mangaChapters/chp_hijack` | `PERMISSION_DENIED` |
