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
  const [mutation, mutationResults] = useMutation<any>(eventCreateMutationGQL, {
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

export const useEventUpdateMutation = () => {
  const [mutation, mutationResults] = useMutation<any>(eventUpdateMutationGQL, {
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

export const useImportCreateMutation = () => {
  const [mutation, mutationResults] = useMutation<any>(
    dataImportCreateMutationGQL,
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

export const useImportUpdateMutation = () => {
  const [mutation, mutationResults] = useMutation<any>(
    dataImportUpdateMutationGQL,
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

export const useDataExportCreateMutation = () => {
  const [mutation, mutationResults] = useMutation<any>(
    dataExportCreateMutationGQL,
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
