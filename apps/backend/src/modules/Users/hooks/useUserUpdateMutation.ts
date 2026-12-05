import { userUpdateMutationGQL } from "@culturemap/core";
import { useMutation } from "@apollo/client/react";
import { withGraphQLErrors } from "~/utils/mutationResult";

import { useConfig } from "~/hooks";

export const useUserUpdateMutation = () => {
  const config = useConfig();
  const [mutation, mutationResults] = useMutation<unknown>(
    userUpdateMutationGQL,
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
