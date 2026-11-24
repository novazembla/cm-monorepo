import graphqlTag from "graphql-tag";

const { gql } = graphqlTag;

export const userProfileReadQueryGQL = gql`
  query userProfileRead($scope: String!, $id: Int!) {
    userProfileRead(scope: $scope, id: $id) {
      id
      firstName
      lastName
      email
      emailVerified
      profileImageId
      profileImage {
        id
        meta
        status
      }
    }
  }
`;

export default userProfileReadQueryGQL;
