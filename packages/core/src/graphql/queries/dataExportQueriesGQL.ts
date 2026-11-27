import graphqlTag from "graphql-tag";

const { gql } = graphqlTag;

export const dataExportsQueryGQL = gql`
  query dataExports(
    $where: JSON
    $orderBy: JSON
    $pageIndex: Int
    $pageSize: Int
  ) {
    dataExports(
      where: $where
      orderBy: $orderBy
      pageIndex: $pageIndex
      pageSize: $pageSize
    ) {
      dataExports {
        id
        title
        status
        ownerId
        updatedAt
      }
      totalCount
    }
  }
`;

export const dataExportReadQueryGQL = gql`
  query dataExportRead($id: Int!, $type: String!) {
    dataExportRead(id: $id, type: $type) {
      id
      title
      type
      lang
      log
      errors
      status
      meta
      file {
        id
        status
        meta
      }
      createdAt
      updatedAt
    }
  }
`;

export default dataExportsQueryGQL;
