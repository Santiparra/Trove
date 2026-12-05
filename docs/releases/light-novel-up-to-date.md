# Up to date for Light Novels

- **Mark a series as Up to date.** Use this manual status when you have read all currently published volumes and want to keep the series separate from completed or paused reads. Changing the status does not mark any volumes as read or set a series total.
- **Find active reads first.** The portal and library lists follow the same status priority: Reading, Up to date, Up next, Read, Paused, Did not finish, and To read. You can still sort by another column in the library table.

The SQLite schema remains at version 12. The logical backup format moves to version 13 to preserve the new status. Trove still restores version 12 backups. If you need to return to an older Trove release, use a backup made before updating.

See the [Light Novel tracking guide](../usage.md#novel-level-tracking).
