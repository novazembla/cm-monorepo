import graphqlTag from "graphql-tag";

const { gql } = graphqlTag;

export const fileDeleteMutationGQL = gql`
  mutation fileDelete($id: Int!) {
    fileDelete(id: $id) {
      result
    }
  }
`;
