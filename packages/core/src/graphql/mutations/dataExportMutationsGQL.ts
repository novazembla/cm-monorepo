import graphqlTag from "graphql-tag";

const { gql } = graphqlTag;

export const dataExportCreateMutationGQL = gql`
  mutation dataExportCreate($data: DataExportUpsertInput!) {
    dataExportCreate(data: $data) {
      id
      title
      log
      errors
      meta
      status
    }
  }
`;

export const dataExportDeleteMutationGQL = gql`
  mutation dataExportDelete($id: Int!, $type: String!) {
    dataExportDelete(id: $id, type: $type) {
      result
    }
  }
`;
