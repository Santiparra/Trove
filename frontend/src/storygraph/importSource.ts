import { createContext, useContext } from "react";
import * as StoryGraph from "../../bindings/github.com/Santiparra/Trove/internal/desktop/storygraph";
import * as MAL from "../../bindings/github.com/Santiparra/Trove/internal/desktop/myanimelist";
import type { Review as MALReview } from "../../bindings/github.com/Santiparra/Trove/internal/myanimelist/models";
import type { Review } from "../../bindings/github.com/Santiparra/Trove/internal/storygraph/models";

export type ImportSource = "storygraph" | "myanimelist";

function malReview(review: MALReview | null): Review | null {
  if (!review) return null;
  return {
    ...review,
    booksPolicy: review.mangaPolicy,
    rows: review.rows.map((row) => ({
      number: row.number,
      destination: row.destination,
      matches: row.matches,
      rating: row.rating,
      fields: {
        title: row.title,
        "mal id": row.malID,
        "read status": row.status,
        ...(row.chaptersRead != null && {
          "chapters read": String(row.chaptersRead),
        }),
        ...(row.volumesRead != null && {
          "volumes read": String(row.volumesRead),
        }),
        ...(row.rating != null && { "star rating": String(row.rating) }),
        ...(row.comments && { review: row.comments }),
        ...(row.tags?.length && { tags: row.tags.join(", ") }),
        ...(row.startedOn && { "start date": row.startedOn }),
        ...(row.finishedOn && { "finish date": row.finishedOn }),
      },
    })),
  };
}

const storyGraphAPI = {
  ...StoryGraph,
  Open: StoryGraph.OpenCSV,
};

const malAPI = {
  ...MAL,
  Current: () => MAL.Current().then(malReview),
  Open: (id: string) => MAL.OpenExport(id).then(malReview),
  SetDestinations: (...args: Parameters<typeof MAL.SetDestinations>) =>
    MAL.SetDestinations(...args).then(malReview),
  SetPolicies: (...args: Parameters<typeof MAL.SetPolicies>) =>
    MAL.SetPolicies(...args).then(malReview),
  SetQueue: (...args: Parameters<typeof MAL.SetQueue>) =>
    MAL.SetQueue(...args).then(malReview),
  Decide: (...args: Parameters<typeof MAL.Decide>) =>
    MAL.Decide(...args).then(malReview),
  DecideManualBatch: (...args: Parameters<typeof MAL.DecideManualBatch>) =>
    MAL.DecideManualBatch(...args).then(malReview),
  ContinueImpact: undefined,
  TargetEditions: undefined,
};

export const ImportSourceContext = createContext<ImportSource>("storygraph");

export function useImportSource() {
  const mal = useContext(ImportSourceContext) === "myanimelist";
  return {
    api: mal ? malAPI : storyGraphAPI,
    mal,
    first: mal ? "manga" : "books",
  };
}
