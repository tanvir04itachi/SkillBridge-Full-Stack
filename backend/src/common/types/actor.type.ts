import { Role } from '@/common/enums/role.enum';

/** Who performed an action. Scheduled work uses SYSTEM_ACTOR, which has no ID. */
export interface Actor {
  id: string | null;
  role: Role | 'SYSTEM';
  ipAddress: string | null;
}

/** A signed-in person. */
export interface UserActor extends Actor {
  id: string;
  role: Role;
}

export const SYSTEM_ACTOR: Actor = { id: null, role: 'SYSTEM', ipAddress: null };

export function isStaff(actor: Pick<Actor, 'role'>): boolean {
  return actor.role === Role.MODERATOR || actor.role === Role.ADMIN;
}
