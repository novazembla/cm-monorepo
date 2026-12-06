import {
  locationUpdateMutationGQL,
  locationCreateMutationGQL,
  dataImportCreateMutationGQL,
  dataImportUpdateMutationGQL,
  dataExportCreateMutationGQL,
} from "@culturemap/core";
import { useMutation } from "@apollo/client/react";
import { withGraphQLErrors } from "~/utils/mutationResult";

export const useLocationCreateMutation = () => {
  const [mutation, mutationResults] = useMutation<
    { locationCreate: { id: number } },
    { data: Record<string, unknown> }
  >(locationCreateMutationGQL, {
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

export const useLocationUpdateMutation = () => {
  const [mutation, mutationResults] = useMutation<
    {
      locationUpdate: {
        id: number;
        status: number;
        slug?: Record<string, string> | null;
      };
    },
    { id: number; data: Record<string, unknown> }
  >(locationUpdateMutationGQL, {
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

export const useImportCreateMutation = () => {
  const [mutation, mutationResults] = useMutation<
    { dataImportCreate: { id: number } },
    { data: Record<string, unknown> }
  >(dataImportCreateMutationGQL, {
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

export const useImportUpdateMutation = () => {
  const [mutation, mutationResults] = useMutation<
    unknown,
    { id: number; data: Record<string, unknown> }
  >(dataImportUpdateMutationGQL, {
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

export const useDataExportCreateMutation = () => {
  const [mutation, mutationResults] = useMutation<
    unknown,
    { data: Record<string, unknown> }
  >(dataExportCreateMutationGQL, {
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
