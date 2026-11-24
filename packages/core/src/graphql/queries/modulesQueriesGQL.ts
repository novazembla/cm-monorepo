import graphqlTag from "graphql-tag";

const { gql } = graphqlTag;

export const modulesQueryGQL = gql`
  query modules {
    modules {
      id
      key
      name
      createdAt
      updatedAt
    }
  }
`;

export default modulesQueryGQL;
