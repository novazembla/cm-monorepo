import { authVerifyEmailMutationGQL } from "@culturemap/core";
import { useMutation } from "@apollo/client/react";
import { withGraphQLErrors } from "~/utils/mutationResult";

export const useAuthVerifyEmailMutation = () => {
  const [mutation, mutationResults] = useMutation<unknown>(
    authVerifyEmailMutationGQL
  );

  // full login function
  const execute = (token: string) => {
    return mutation({
      variables: {
        token,
      },
    }).then(withGraphQLErrors);
  };
  return [execute, mutationResults] as const;
};
