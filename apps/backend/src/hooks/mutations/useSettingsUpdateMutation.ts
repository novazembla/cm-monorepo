import { settingsUpdateMutationGQL } from "@culturemap/core";
import { useMutation } from "@apollo/client/react";
import { withGraphQLErrors } from "~/utils/mutationResult";

export const useSettingsUpdateMutation = () => {
  const [mutation, mutationResults] = useMutation<unknown>(
    settingsUpdateMutationGQL,
    {
      // onCompleted: (data) => {},
    }
  );

  const execute = (data: Record<string, unknown>[]) => {
    return mutation({
      variables: {
        data,
      },
    }).then(withGraphQLErrors);
  };
  return [execute, mutationResults] as const;
};
