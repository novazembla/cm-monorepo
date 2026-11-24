import graphqlTag from "graphql-tag";

const { gql } = graphqlTag;

export const imageStatusGQL = gql`
  query imageStatus($id: Int!) {
    imageStatus(id: $id) {
      id
      status
      meta
    }
  }
`;

export default imageStatusGQL;
