-- Digest of the disk copy in transit. Keep the previous sync baseline
-- intact until the move is complete so external Markdown edits still import.
ALTER TABLE folder_files ADD COLUMN moving_sha256 BLOB;
