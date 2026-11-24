import graphqlTag from "graphql-tag";

const { gql } = graphqlTag;

export const eventsQueryGQL = gql`
  query events($where: JSON, $orderBy: JSON, $pageIndex: Int, $pageSize: Int) {
    events(
      where: $where
      orderBy: $orderBy
      pageIndex: $pageIndex
      pageSize: $pageSize
    ) {
      events {
        id
        ownerId
        title
        slug
        status
        description
        isFree
        ticketFee
        isImported
        meta
        updatedAt
        dates {
          id
          date
          begin
          end
        }
      }
      totalCount
    }
  }
`;

export const eventsSearchGQL = gql`
  query events($where: JSON) {
    events(where: $where, orderBy: { id: "asc" }, pageIndex: 0, pageSize: 50) {
      events {
        id
        title
      }
      totalCount
    }
  }
`;

export const eventGQL = gql`
  query event($id: Int!) {
    event(id: $id) {
      id
      ownerId
      title
      slug
      status
      description
      metaDesc
      isFree
      ticketFee
      isImported
      meta
      socialMedia
      dates {
        id
        date
        begin
        end
      }
      terms {
        id
        name
        slug
      }
      primaryTerms {
        id
        name
        slug
      }
      locations {
        id
        title
        description
        lat
        lng
      }
    }
  }
`;
export default eventsQueryGQL;
