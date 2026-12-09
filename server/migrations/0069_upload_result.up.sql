alter table upload_sessions add column if not exists file_id text references files(id) on delete set null;
