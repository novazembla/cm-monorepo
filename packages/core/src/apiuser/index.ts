import { roles } from "../roles/index.js";
import type { RoleNames, PermissionNames } from "../roles/index.js";
import type { AppScopes } from "../types/index.js";
import type { ShareGrant } from "../ability/index.js";

export interface AuthenticatedApiUserFunctions {
  is(name: RoleNames): boolean;
  has(names: RoleNames | RoleNames[]): boolean;
  can(permissions: PermissionNames | PermissionNames[]): boolean;
}

export interface AuthenticatedApiUserData {
  id: number;
  role: RoleNames;
  roles: RoleNames[];
  permissions: PermissionNames[];
  scope: AppScopes;
  /** what the holder of an edit link may touch; set only for the role `share` */
  share?: ShareGrant;
}

export interface AuthenticatedAppUserData extends AuthenticatedApiUserData {
  firstName: string;
  lastName: string;
}

export interface AuthenticatedAppUser
  extends AuthenticatedAppUserData,
    AuthenticatedApiUserFunctions {
  firstName: string;
  lastName: string;
}

export interface AuthenticatedApiUser
  extends AuthenticatedApiUserData,
    AuthenticatedApiUserFunctions {}

export interface JwtPayloadAuthenticatedApiUser {
  id: number;
  firstName?: string;
  lastName?: string;
  scope?: string;
  role?: string;
  roles?: RoleNames[];
  permissions?: PermissionNames[];
}

const is = (role: RoleNames, name: RoleNames): boolean => name === role;

const has = (roles: RoleNames[], names: RoleNames | RoleNames[]): boolean =>
  (Array.isArray(names) ? names : [names]).some((name) => roles.includes(name));

const can = (
  permissions: PermissionNames[],
  perms: PermissionNames | PermissionNames[]
): boolean =>
  (Array.isArray(perms) ? perms : [perms]).some((perm) =>
    permissions.includes(perm)
  );

export const createAuthenticatedApiUser = (
  id: number,
  role: RoleNames,
  roles: RoleNames[],
  permissions: PermissionNames[],
  scope: AppScopes
): AuthenticatedApiUser => {
  const user: AuthenticatedApiUser = {
    id,
    role,
    roles,
    permissions,
    scope,
    is(name: RoleNames) {
      return is(this.role, name);
    },
    has(names: RoleNames | RoleNames[]) {
      return has(this.roles, names);
    },
    can(perms: PermissionNames | PermissionNames[]) {
      return can(this.permissions, perms);
    },
  };

  return user;
};

/**
 * The caller of an edit link. It has no user row: its id is 0, which no user has, so every check
 * that compares an id with a user fails closed.
 */
export const createShareApiUser = (
  grant: ShareGrant,
  scope: AppScopes
): AuthenticatedApiUser => ({
  ...createAuthenticatedApiUser(
    0,
    "share",
    roles.getExtendedRoles("share"),
    roles.getExtendedPermissions("share"),
    scope
  ),
  share: grant,
});

export const createAuthenticatedAppUser = (
  appUserData: AuthenticatedAppUserData,
  scope: AppScopes
): AuthenticatedAppUser => {
  const user: AuthenticatedAppUser = {
    id: appUserData.id,
    role: appUserData.role,
    roles: appUserData.roles,
    permissions: appUserData.permissions,
    firstName: appUserData.firstName,
    lastName: appUserData.lastName,
    scope,
    is(name: RoleNames) {
      return is(this.role, name);
    },
    has(names: RoleNames | RoleNames[]) {
      return has(this.roles, names);
    },
    can(perms: PermissionNames | PermissionNames[]) {
      return can(this.permissions, perms);
    },
  };

  return user;
};
