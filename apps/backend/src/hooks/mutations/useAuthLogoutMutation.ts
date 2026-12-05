import { authLogoutMutationGQL } from "@culturemap/core";
import { useMutation } from "@apollo/client/react";
import { withGraphQLErrors } from "~/utils/mutationResult";

export const useAuthLogoutMutation = () => {
  const [mutation, mutationResults] = useMutation<unknown>(
    authLogoutMutationGQL,
    {
      // onCompleted: async (data) => {
      // },
    }
  );

  // full login function
  const execute = (userId: number) => {
    return mutation({
      variables: {
        userId,
      },
    }).then(withGraphQLErrors);
  };
  return [execute, mutationResults] as const;
};
