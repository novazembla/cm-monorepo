import { configureStore } from "@reduxjs/toolkit";
import { save, load } from "redux-localstorage-simple";

import * as slices from "./slices";

// The refresh flags describe a request of the page that saved them; a new page starts with none running.
const loadState = (): ReturnType<typeof load> => {
  const saved = load() as { user?: Record<string, unknown> } & Record<
    string,
    unknown
  >;
  return saved.user
    ? {
        ...saved,
        user: { ...saved.user, refreshing: false, allowRefresh: true },
      }
    : saved;
};

export const store = configureStore({
  reducer: {
    modules: slices.modules,
    router: slices.router,
    settings: slices.settings,
    user: slices.user,
  },
  middleware: (getDefaultMiddleware) => {
    if (typeof window !== "undefined") {
      return getDefaultMiddleware().concat(save({ debounce: 500 }));
    }
    return getDefaultMiddleware();
  },
  preloadedState: typeof window !== "undefined" ? loadState() : undefined,
  devTools: import.meta.env.DEV,
});

// Infer the `RootState` and `AppDispatch` types from the store itself
export type RootState = ReturnType<typeof store.getState>;
// Inferred type: {posts: PostsState, comments: CommentsState, users: UsersState}
export type AppDispatch = typeof store.dispatch;
