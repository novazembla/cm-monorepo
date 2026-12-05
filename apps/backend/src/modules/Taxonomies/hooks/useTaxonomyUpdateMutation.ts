import { taxonomyUpdateMutationGQL } from "@culturemap/core";
import { useMutation } from "@apollo/client/react";
import { withGraphQLErrors } from "~/utils/mutationResult";

export const useTaxonomyUpdateMutation = () => {
  const [mutation, mutationResults] = useMutation<unknown>(
    taxonomyUpdateMutationGQL,
    {
      // onCompleted: (data) => {},
    }
  );

  const execute = (id: number, data: Record<string, unknown>) => {
    return mutation({
      variables: {
        id,
        data,
      },
    }).then(withGraphQLErrors);
  };
  return [execute, mutationResults] as const;
};
