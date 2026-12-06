import {
  eventCreateMutationGQL,
  dataExportCreateMutationGQL,
  eventUpdateMutationGQL,
  dataImportCreateMutationGQL,
  dataImportUpdateMutationGQL,
} from "@culturemap/core";
import { useMutation } from "@apollo/client/react";
import { withGraphQLErrors } from "~/utils/mutationResult";

export const useEventCreateMutation = () => {
  const [mutation, mutationResults] = useMutation<
    { eventCreate: { id: number } },
    { data: Record<string, unknown> }
  >(eventCreateMutationGQL, {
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

export const useEventUpdateMutation = () => {
  const [mutation, mutationResults] = useMutation<
    {
      eventUpdate: {
        id: number;
        status: number;
        dates?:
          | { id: number; date: string; begin: string; end: string }[]
          | null;
        slug?: Record<string, string> | null;
      };
    },
    { id: number; data: Record<string, unknown> }
  >(eventUpdateMutationGQL, {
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
