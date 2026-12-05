import { userProfilePasswordUpdateMutationGQL } from "@culturemap/core";
import { useMutation } from "@apollo/client/react";
import { withGraphQLErrors } from "~/utils/mutationResult";

import { useConfig } from "~/hooks";

export const useUserProfilePasswordUpdateMutation = () => {
  const config = useConfig();
  const [mutation, mutationResults] = useMutation<unknown>(
    userProfilePasswordUpdateMutationGQL,
    {
      // onCompleted: (data) => {},
    }
  );

  const execute = (id: number, password: string) => {
    return mutation({
      variables: {
        scope: config.scope,
        id,
        password,
      },
    }).then(withGraphQLErrors);
  };
  return [execute, mutationResults] as const;
};
