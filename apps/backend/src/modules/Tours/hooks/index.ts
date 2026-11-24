import {
  tourStopUpdateMutationGQL,
  tourUpdateMutationGQL,
  tourCreateMutationGQL,
  tourStopCreateMutationGQL,
  tourReorderTourStopsMutationGQL,
  tourStopDeleteMutationGQL,
} from "@culturemap/core";
import { useMutation } from "@apollo/client/react";
import { withGraphQLErrors } from "~/utils/mutationResult";

export const useTourCreateMutation = () => {
  const [mutation, mutationResults] = useMutation<any>(tourCreateMutationGQL, {
    // onCompleted: (data) => {},
  });

  const execute = (data: any) => {
    return mutation({
      variables: {
        data,
      },
    }).then(withGraphQLErrors);
  };
  return [execute, mutationResults] as const;
};

export const useTourUpdateMutation = () => {
  const [mutation, mutationResults] = useMutation<any>(tourUpdateMutationGQL, {
    // onCompleted: (data) => {},
  });

  const execute = (id: number, data: any) => {
    return mutation({
      variables: {
        id,
        data,
      },
    }).then(withGraphQLErrors);
  };
  return [execute, mutationResults] as const;
};

export const useTourReorderTourStopsMutation = () => {
  const [mutation, mutationResults] = useMutation<any>(
    tourReorderTourStopsMutationGQL,
    {
      // onCompleted: (data) => {},
    }
  );

  const execute = (id: number, data: any[]) => {
    return mutation({
      variables: {
        id,
        data,
      },
    }).then(withGraphQLErrors);
  };
  return [execute, mutationResults] as const;
};

export const useTourStopCreateMutation = () => {
  const [mutation, mutationResults] = useMutation<any>(
    tourStopCreateMutationGQL,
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

export const useTourStopUpdateMutation = () => {
  const [mutation, mutationResults] = useMutation<any>(
    tourStopUpdateMutationGQL,
    {
      // onCompleted: (data) => {},
    }
  );

  const execute = (id: number, data: any) => {
    return mutation({
      variables: {
        id,
        data,
      },
    }).then(withGraphQLErrors);
  };
  return [execute, mutationResults] as const;
};

/** @public */
export const useTourStopDeleteMutation = () => {
  const [mutation, mutationResults] = useMutation<any>(
    tourStopDeleteMutationGQL
  );

  const execute = (id: number) => {
    return mutation({
      variables: {
        id,
      },
    }).then(withGraphQLErrors);
  };
  return [execute, mutationResults] as const;
};
