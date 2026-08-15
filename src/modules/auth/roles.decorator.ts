import { SetMetadata } from '@nestjs/common';
import { RolesTypes } from '../../generated/prisma/enums';

export const ROLES_KEY = 'roles';
export const Roles = (...roles: RolesTypes[]) => SetMetadata(ROLES_KEY, roles);
