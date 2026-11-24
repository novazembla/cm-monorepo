import graphqlTag from "graphql-tag";

const { gql } = graphqlTag;

export const imageDeleteMutationGQL = gql`
  mutation imageDelete($id: Int!) {
    imageDelete(id: $id) {
      result
    }
  }
`;
