-- Activities use text ids (slugs), places use uuids.
alter table private.link_checks alter column ref_id type text;
