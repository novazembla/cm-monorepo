import { pageUpdateMutationGQL } from "@culturemap/core";
import { useMutation } from "@apollo/client/react";
import { withGraphQLErrors } from "~/utils/mutationResult";

type PageUpdateResult = {
  pageUpdate: {
    id: number;
    status: number;
    slug?: Record<string, string> | null;
  };
};

export const usePageUpdateMutation = () => {
  const [mutation, mutationResults] = useMutation<
    PageUpdateResult,
    { id: number; data: Record<string, unknown> }
  >(pageUpdateMutationGQL, {
    // onCompleted: (data) => {},
  });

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
