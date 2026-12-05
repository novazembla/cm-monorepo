import { pageCreateMutationGQL } from "@culturemap/core";
import { useMutation } from "@apollo/client/react";
import { withGraphQLErrors } from "~/utils/mutationResult";

type PageCreateResult = { pageCreate: { id: number } };

export const usePageCreateMutation = () => {
  const [mutation, mutationResults] = useMutation<
    PageCreateResult,
    { data: Record<string, unknown> }
  >(pageCreateMutationGQL, {
    // onCompleted: (data) => {},
  });

  const execute = (data: Record<string, unknown>) => {
    return mutation({
      variables: {
        data,
      },
    }).then(withGraphQLErrors);
  };
  return [execute, mutationResults] as const;
};
