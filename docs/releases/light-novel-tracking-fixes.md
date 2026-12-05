# Light Novel tracking fixes

- **Recover missing StoryGraph progress.** If an earlier import left a novel's completed count unknown, Trove can recover it from consecutive volumes already marked as read. For example, volumes 1–3 count as three completions without reopening the CSV. The series total and reading status are preserved.
- **Choose how to handle reading gaps.** When starting or finishing an advanced volume through tracking, you can mark the missing earlier volumes as read, keep the gap, or cancel. Starting at volume 15 can mark volumes 1–14 as read without adding reading dates, while volume 15 stays in progress. Keeping the gap leaves the consecutive count at the last uninterrupted completion.
- **Return to local tracking from the catalog.** Selecting a registered volume from the catalog gallery opens that volume in the local novel profile, with its tracking controls.

The SQLite schema and logical backup format remain at version 12. See the [Light Novel tracking guide](../usage.md#novel-level-tracking).
