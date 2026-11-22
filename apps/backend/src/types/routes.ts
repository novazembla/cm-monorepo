
import { RouteProps } from "react-router-dom";

import type {
  AppAction,
  AppSubjectName,
  PermissionNames,
  RoleNames,
} from "@culturemap/core";

/** A question to the shared ability: may the user `action` the `subject` (the loaded `record`, if there is one)? */
export interface AbilityQuestion {
  action: AppAction;
  subject: AppSubjectName;
  /** the loaded record: its owner and status decide; without it the question is about the model */
  record?: Record<string, unknown> | null;
  /** a single field of the record (field-level rules) */
  field?: string;
  /**
   * On a screen of one record: without the loaded record only a user who may act on every
   * record passes (an owner's right is not known before the record is there)
   */
  requireRecord?: boolean;
}

export type RouteCompontent = React.FC | React.FC<{ id: number }> | React.FC<{ key: string }>

export interface RouteParams {
  key: string;
  path: string;
  component: RouteCompontent;
  exact: boolean;
}

/** @public */
export interface RoutePrivateUserCanParams extends RouteParams {
  userCan: PermissionNames | PermissionNames[];
}

/** @public */
export interface RoutePrivateUserIsParams extends RouteParams {
  userIs: RoleNames | RoleNames[];
}

export interface ModuleAccessRules {
  userIs?: RoleNames | RoleNames[] | undefined;
  userCan?: PermissionNames | PermissionNames[] | undefined;
  /** decided by the same rules as the API (`defineAbilityFor`), with the loaded record */
  userMay?: AbilityQuestion | undefined;
}

export interface RoutePrivateParams extends RouteParams, ModuleAccessRules {}

export interface AppRouteProps extends RouteProps, ModuleAccessRules {
  key: string;
}