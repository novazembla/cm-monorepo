import { useMemo } from "react";
import { defineAbilityFor, caslSubject } from "@culturemap/core";
import type { AppAbility } from "@culturemap/core";

import type { AbilityQuestion } from "~/types";

import { useTypedSelector } from "~/hooks/useTypedSelector";

/** The rules of the logged-in user, the same rules the API applies (built from the permissions of the user). */
export const useAbility = (): AppAbility => {
  const appUserData = useTypedSelector(({ user }) => user.appUserData);

  return useMemo(
    () =>
      defineAbilityFor(
        appUserData && appUserData.id
          ? { id: appUserData.id, permissions: appUserData.permissions }
          : null
      ),
    [appUserData]
  );
};

export const abilityAllows = (
  ability: AppAbility,
  { action, subject, record, field, requireRecord }: AbilityQuestion
): boolean => {
  if (!record && requireRecord)
    return ability
      .rulesFor(action, subject)
      .some(
        (rule: { inverted?: boolean; conditions?: unknown }) =>
          !rule.inverted && !rule.conditions
      );

  return ability.can(
    action,
    // a copy: the records of the Apollo cache are frozen and the subject type is written onto the object
    record ? caslSubject(subject, { ...record }) : subject,
    field
  );
};
