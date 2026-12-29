// src/config/tournament.ts
// Tournament configuration, kept apart from the pure logic (utils/tournament.ts).

import type { GroupId } from '../utils/tournament'

/** Court number each group uses during the round-robin (venue configuration). */
export const GROUP_COURTS: Record<GroupId, number> = { A: 9, B: 10, C: 11, D: 12 }
