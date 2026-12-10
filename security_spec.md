# Firestore Security Specification

## 1. Data Invariants
- `/worldMaps/{mapId}` contains public, non-PII 3D game world geometry and spawn coordinates; `get` is permitted only for valid alphanumeric/underscore/hyphen document IDs (`<= 64` chars), `list` is denied, and writes are strictly restricted to verified administrators (`request.auth.token.email_verified == true` and admin email or `/admins/{uid}` entry).
- Every array inside `WorldMap` (`portals <= 8`, `guardSpawns <= 16`, `landmarks <= 24`, `monsterSpawns <= 24`, `crystalCoords <= 24`, `treeCoords <= 200`, `rockCoords <= 80`) is strictly bounded and type-checked on its first element.
- `/playerSaves/{userId}` stores non-PII player combat progression, exact coordinates, transformation state (`isTransformed`), user settings & graphics/audio/camera preferences (`preferences`), gold, bag inventory counts, per-piece gear counts (`pieceCounts` across `starter`/`kings1`/`kings2` x 8 independent slots `helm`, `armor`, `arms`, `boots`, `ring`, `neck`, `sword`, `bow`), independent 8-slot equipped map (`equippedGear`), armor sets, equipped armor/weapon state, and statistics (`userId`, `displayName`, `level`, `exp`, `monstersSlain`, `bossesSlain`, `manaHits`, `highestDamage`, `gold`, `hpPotions`, `divineElixirs`, `manaShards`, `beastTrophies`, `bossCores`, `starterSets`, `kings1Sets`, `kings2Sets`, `pieceCounts`, `equippedSet`, `equippedGear`, `armorEquipped`, `weaponMode`, `isTransformed`, `preferences`, `lastMapId`, `lastPosX`, `lastPosZ`, `lastYaw`, `playerHp`, `updatedAt`); only the authenticated owner (`request.auth.uid == userId`) or verified admin may read/write, and `userId` is immutable.
- All timestamps (`updatedAt`) must equal `request.time`.

## 2. Adversarial Test Payloads
1. Unauthenticated write to `/worldMaps/village_stamina_v1` -> `PERMISSION_DENIED`.
2. Non-admin verified user attempt to overwrite `/worldMaps/village_stamina_v1` -> `PERMISSION_DENIED`.
3. Admin with `email_verified: false` attempt to write `/worldMaps/village_stamina_v1` -> `PERMISSION_DENIED`.
4. Path poisoning with oversized `mapId` (>128 chars) or invalid characters -> `PERMISSION_DENIED`.
5. Shadow field injection (`extraAdminFlag: true`) in `worldMaps` or `playerSaves` -> `PERMISSION_DENIED`.
6. Unbounded array injection (`treeCoords` length > 200) -> `PERMISSION_DENIED`.
7. Forged `updatedAt` client timestamp (`!= request.time`) -> `PERMISSION_DENIED`.
8. Cross-user read/write of `/playerSaves/{otherUid}` -> `PERMISSION_DENIED`.
9. Mutating `userId` field during `/playerSaves/{uid}` update -> `PERMISSION_DENIED`.
10. Blanket collection list query on `/worldMaps` or `/playerSaves` -> `PERMISSION_DENIED`.
11. Out-of-bounds `level` (< 1 or > 50), invalid `equippedSet`/`weaponMode`/`equippedGear` values, negative/oversized `pieceCounts`, or negative `monstersSlain`/`bossesSlain`/`highestDamage`/`kings1Sets`/`kings2Sets` in `playerSaves` -> `PERMISSION_DENIED`.
12. Client write to `/admins/{uid}` -> `PERMISSION_DENIED`.
