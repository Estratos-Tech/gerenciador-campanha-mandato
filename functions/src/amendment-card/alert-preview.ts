export type PreviewEvent = {
  id: string;
  origin: string;
  at: string | null;
  sortAt?: string | null;
};
export type PreviewFeed<T extends PreviewEvent> = {
  events: T[];
  hasNext: boolean;
  failed?: boolean;
};
/** Matches each source cursor: time descending, then ID descending; origin breaks cross-source ties. */
export function compareAlertEvents(a: PreviewEvent, b: PreviewEvent) {
  return (
    (b.sortAt === undefined ? b.at || "" : b.sortAt || "").localeCompare(
      a.sortAt === undefined ? a.at || "" : a.sortAt || "",
    ) ||
    b.id.localeCompare(a.id) ||
    a.origin.localeCompare(b.origin)
  );
}
export async function alertPreviewPage<T extends PreviewEvent>(
  input: Record<string, PreviewFeed<T>>,
  page: number,
  load: (origin: string) => Promise<PreviewFeed<T>>,
  active = () => true,
) {
  const feeds = { ...input },
    needed = page * 10 + 1;
  for (;;) {
    if (!active()) throw new Error("Preview cancelled");
    const events = [
      ...new Map(
        Object.values(feeds)
          .flatMap((feed) => feed.events)
          .map((event) => [event.origin + ":" + event.id, event]),
      ).values(),
    ].sort(compareAlertEvents);
    const cutoff = events[needed - 1];
    const incomplete = Object.entries(feeds).filter(
      ([, feed]) =>
        !feed.failed &&
        feed.hasNext &&
        (!cutoff ||
          !feed.events.length ||
          compareAlertEvents(
            [...feed.events].sort(compareAlertEvents).at(-1)!,
            cutoff,
          ) < 0),
    );
    if (!incomplete.length)
      return {
        events: events.slice((page - 1) * 10, page * 10),
        hasNext:
          events.length > page * 10 ||
          Object.values(feeds).some((feed) => !feed.failed && feed.hasNext),
        partial: Object.values(feeds).some((feed) => feed.failed),
      };
    await Promise.all(
      incomplete.map(async ([origin, previous]) => {
        try {
          const next = await load(origin);
          if (next.hasNext && next.events.length <= previous.events.length)
            throw Error("Cursor did not advance");
          feeds[origin] = next;
        } catch {
          feeds[origin] = { ...previous, failed: true };
        }
      }),
    );
  }
}
