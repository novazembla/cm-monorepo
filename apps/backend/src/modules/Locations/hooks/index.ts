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
  const [mutation, mutationResults] = useMutation<any>(
    locationCreateMutationGQL,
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

export const useLocationUpdateMutation = () => {
  const [mutation, mutationResults] = useMutation<any>(
    locationUpdateMutationGQL,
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
