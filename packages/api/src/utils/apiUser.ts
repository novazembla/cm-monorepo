import type { User } from "../generated/prisma/client.js";
import type { RoleNames, AuthenticatedApiUser } from "@culturemap/core";
import { createAuthenticatedApiUser, roles } from "@culturemap/core";

export const createApiUserFromUser = (
  user: Pick<User, "id" | "role">
): AuthenticatedApiUser | null => {
  if (!user?.id) return null;

  try {
    return createAuthenticatedApiUser(
      user.id,
      user.role as RoleNames,
      user.role ? roles.getExtendedRoles(user.role as RoleNames) : [],
      user.role ? roles.getExtendedPermissions(user.role as RoleNames) : [],
      "api"
    );
  } catch {
    // a role the rules do not know gives no api user
  }

  return null;
};
