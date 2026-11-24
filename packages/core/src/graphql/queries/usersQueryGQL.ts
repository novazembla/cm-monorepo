import graphqlTag from "graphql-tag";

const { gql } = graphqlTag;

export const usersQueryGQL = gql`
  query users($where: JSON, $orderBy: JSON, $pageIndex: Int, $pageSize: Int) {
    users(
      where: $where
      orderBy: $orderBy
      pageIndex: $pageIndex
      pageSize: $pageSize
    ) {
      users {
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
      totalCount
    }
  }
`;

export default usersQueryGQL;
