import graphqlTag from "graphql-tag";

const { gql } = graphqlTag;

export const userReadQueryGQL = gql`
  query userRead($scope: String!, $id: Int!) {
    userRead(scope: $scope, id: $id) {
      id
      firstName
      lastName
      email
      emailVerified
      role
      userBanned
      ownsEventImports
      ownsContentOnDelete
      ownsSubmittedSuggestions
      createdAt
      updatedAt
    }
  }
`;

export default userReadQueryGQL;
