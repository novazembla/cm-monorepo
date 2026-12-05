import { userProfileUpdateMutationGQL } from "@culturemap/core";
import { useMutation } from "@apollo/client/react";
import { withGraphQLErrors } from "~/utils/mutationResult";

import { useConfig } from "~/hooks";

export const useUserProfileUpdateMutation = () => {
  const config = useConfig();
  const [mutation, mutationResults] = useMutation<unknown>(
    userProfileUpdateMutationGQL,
    {
      // onCompleted: (data) => {},
    }
  );

  const execute = (id: number, data: Record<string, unknown>) => {
    return mutation({
      variables: {
        id,
        scope: config.scope,
        data,
      },
    }).then(withGraphQLErrors);
  };
  return [execute, mutationResults] as const;
};
