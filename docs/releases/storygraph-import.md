# Import your StoryGraph library

- **Start with a StoryGraph CSV.** Send each row to Books, Light Novels, both, or neither. Trove saves the review so you can return to it later.
- **Review uncertain matches.** Trove checks your local library first and uses catalog identifiers where available. Pause or resume the queue, choose a destination manually, add without a catalog link, or exclude a row.
- **See the impact before applying.** With either keep policy, you can apply resolved rows while leaving the rest pending. Rebuilding a destination requires all its selected rows to be resolved or excluded and creates a recoverable SQLite copy before changing the library.
- **Bring over personal reading data.** Trove maps supported states, known dates, ratings, reviews, tags, and ownership. Uncertain reading dates stay pending rather than overwriting your history. Reimporting the same entries can reuse their saved identities without adding another copy of the same work or reading.

Light Novel imports apply reading data to a specific volume; reading that volume does not mark the whole novel as read. This release uses SQLite schema 11 and logical backup format 11. Backups include the current import review and the saved links used for reimporting.

See the [import walkthrough](../usage.md#storygraph-import).
