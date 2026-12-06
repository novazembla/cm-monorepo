import graphqlTag from "graphql-tag";

const { gql } = graphqlTag;

export const eventCreateMutationGQL = gql`
  mutation eventCreate($data: EventUpsertInput!) {
    eventCreate(data: $data) {
      id
      ownerId
      title
      slug
      status
      description
      socialMedia
    }
  }
`;

export const eventUpdateMutationGQL = gql`
  mutation eventUpdate($id: Int!, $data: EventUpsertInput!) {
    eventUpdate(id: $id, data: $data) {
      id
      ownerId
      title
      slug
      status
      description
      socialMedia
      dates {
        id
        date
        begin
        end
      }
      lastSavedByShareLink
      updatedAt
    }
  }
`;

export const eventDuplicateMutationGQL = gql`
  mutation eventDuplicate($id: Int!) {
    eventDuplicate(id: $id) {
      id
    }
  }
`;

export const eventDeleteMutationGQL = gql`
  mutation eventDelete($id: Int!) {
    eventDelete(id: $id) {
      result
    }
  }
`;
