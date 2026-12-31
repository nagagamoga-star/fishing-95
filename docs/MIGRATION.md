# Save migration

New key: `fishing95-save-v3` (IndexedDB database `fishing95`, mirrored to localStorage).
On first load the newest v3 save is used; otherwise `fishing95-save-v2` or `-v1` is read
and converted. Old keys are never deleted, so rolling back to v1 keeps the old progress
(but not anything earned in v2).

Kept: coins, totals, caught counts, upgrade levels, unlocked spots, current spot,
prepared tackle. Experience is seeded from the spots already unlocked.
