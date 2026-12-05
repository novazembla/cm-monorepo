import { authPasswordResetMutationGQL } from "@culturemap/core";
import { useMutation } from "@apollo/client/react";
import { withGraphQLErrors } from "~/utils/mutationResult";

export const useAuthPasswordResetMutation = () => {
  const [mutation, mutationResults] = useMutation<unknown>(
    authPasswordResetMutationGQL
  );

  const execute = (password: string, token: string) => {
    return mutation({
      variables: {
        password,
        token,
      },
    }).then(withGraphQLErrors);
  };
  return [execute, mutationResults] as const;
};
