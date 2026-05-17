# Security Specification - NutriSnap

## Data Invariants
1. A user profile can only be created or modified by the authenticated user with the matching UID.
2. Meal logs must belong to a user and can only be created, read, or deleted by that user.
3. Every meal log must include calories, protein, and carbs (integrity check).
4. Timestamps (`createdAt`, `updatedAt`, `timestamp`) must be validated against `request.time`.

## The "Dirty Dozen" Payloads
1. Attempt to create a user profile for a different UID.
2. Attempt to update a meal log belonging to another user.
3. Attempt to read meal logs of another user.
4. Attempt to create a meal log with a manipulated `userId` that doesn't match the auth UID.
5. Attempt to update `createdAt` in a user profile (immutable field).
6. Attempt to update `calories` of a meal log to a negative number.
7. Attempt to inject a 1MB string into the `description` field.
8. Attempt to delete another user's profile.
9. Attempt to create a user profile with an unverified email.
10. Attempt to list all users (blanket read).
11. Attempt to change the `ownerId`/`userId` of an existing meal log.
12. Attempt to create a meal log without required nutrition fields.

## The Test Runner (Conceptual)
All payloads above should return PERMISSION_DENIED.
Valid operations (auth user reading/writing their own data) should return success.
