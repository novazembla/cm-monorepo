import { authPreviewTicketMutationGQL } from "@culturemap/core";
import { useMutation } from "@apollo/client/react";
import { withGraphQLErrors } from "~/utils/mutationResult";

interface PreviewTicketData {
  previewTicket?: { ticket: string; expires: string } | null;
}

export const useAuthPreviewTicketMutation = () => {
  const [mutation, mutationResults] = useMutation<
    PreviewTicketData,
    { path: string }
  >(authPreviewTicketMutationGQL);

  const execute = (path: string) => {
    return mutation({ variables: { path } }).then(withGraphQLErrors);
  };
  return [execute, mutationResults] as const;
};
