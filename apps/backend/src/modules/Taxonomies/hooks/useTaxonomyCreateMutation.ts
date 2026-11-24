import { taxonomyCreateMutationGQL } from "@culturemap/core";
import { useMutation } from "@apollo/client/react";
import { withGraphQLErrors } from "~/utils/mutationResult";

export const useTaxonomyCreateMutation = () => {
  const [mutation, mutationResults] = useMutation<any>(
    taxonomyCreateMutationGQL,
    {
      // onCompleted: (data) => {},
    }
  );

  const execute = (data: any) => {
    return mutation({
      variables: {
        data,
      },
    }).then(withGraphQLErrors);
  };
  return [execute, mutationResults] as const;
};
