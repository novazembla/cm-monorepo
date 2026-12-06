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

type TourVariables = { id: number; data: Record<string, unknown> };
type TourCreateVariables = { data: Record<string, unknown> };
type TourWriteResult = {
  id: number;
  status?: number;
  slug?: Record<string, string> | null;
};

export const useTourCreateMutation = () => {
  const [mutation, mutationResults] = useMutation<
    { tourCreate: TourWriteResult },
    TourCreateVariables
  >(tourCreateMutationGQL, {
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

export const useTourUpdateMutation = () => {
  const [mutation, mutationResults] = useMutation<
    { tourUpdate: TourWriteResult },
    TourVariables
  >(tourUpdateMutationGQL, {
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

export const useTourReorderTourStopsMutation = () => {
  const [mutation, mutationResults] = useMutation<
    unknown,
    { id: number; data: Record<string, unknown>[] }
  >(tourReorderTourStopsMutationGQL, {
    // onCompleted: (data) => {},
  });

  const execute = (id: number, data: Record<string, unknown>[]) => {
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
  const [mutation, mutationResults] = useMutation<
    { tourStopCreate: TourWriteResult },
    TourCreateVariables
  >(tourStopCreateMutationGQL, {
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

export const useTourStopUpdateMutation = () => {
  const [mutation, mutationResults] = useMutation<
    { tourStopUpdate: TourWriteResult },
    TourVariables
  >(tourStopUpdateMutationGQL, {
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

/** @public */
export const useTourStopDeleteMutation = () => {
  const [mutation, mutationResults] = useMutation<unknown, { id: number }>(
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
