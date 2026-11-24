import graphqlTag from "graphql-tag";

const { gql } = graphqlTag;

export const tourCreateMutationGQL = gql`
  mutation tourCreate($data: TourUpsertInput!) {
    tourCreate(data: $data) {
      id
      title
      slug
    }
  }
`;

export const tourUpdateMutationGQL = gql`
  mutation tourUpdate($id: Int!, $data: TourUpsertInput!) {
    tourUpdate(id: $id, data: $data) {
      id
      title
      slug
      status
    }
  }
`;

export const tourReorderTourStopsMutationGQL = gql`
  mutation tourReorderTourStops($id: Int!, $data: [TourStopOrderInput]!) {
    tourReorderTourStops(id: $id, data: $data) {
      id
    }
  }
`;

export const tourDeleteMutationGQL = gql`
  mutation tourDelete($id: Int!) {
    tourDelete(id: $id) {
      result
    }
  }
`;

export const tourStopCreateMutationGQL = gql`
  mutation tourStopCreate($data: TourStopCreateInput!) {
    tourStopCreate(data: $data) {
      id
      title
      tourId
    }
  }
`;

export const tourStopUpdateMutationGQL = gql`
  mutation tourStopUpdate($id: Int!, $data: TourStopUpdateInput!) {
    tourStopUpdate(id: $id, data: $data) {
      id
      title
      number
    }
  }
`;

export const tourStopDeleteMutationGQL = gql`
  mutation tourStopDelete($id: Int!) {
    tourStopDelete(id: $id) {
      result
    }
  }
`;
