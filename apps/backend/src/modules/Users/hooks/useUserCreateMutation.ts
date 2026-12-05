import { userCreateMutationGQL } from "@culturemap/core";
import { useMutation } from "@apollo/client/react";
import { withGraphQLErrors } from "~/utils/mutationResult";

import { useConfig } from "~/hooks";

export const useUserCreateMutation = () => {
  const config = useConfig();
  const [mutation, mutationResults] = useMutation<unknown>(
    userCreateMutationGQL,
    {
      // onCompleted: (data) => {},
    }
  );

  const execute = (data: Record<string, unknown>) => {
    return mutation({
      variables: {
        scope: config.scope,
        data,
      },
    }).then(withGraphQLErrors);
  };
  return [execute, mutationResults] as const;
};
