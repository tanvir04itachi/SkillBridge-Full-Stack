import { Role } from '@/common/enums/role.enum';

export interface AuthenticatedUser {
  id: string;
  email: string;
  role: Role;
  status: string;
  verifiedAt: Date | null;
  graduationDate: string | null;
  twoFactorEnabled: boolean;
}
