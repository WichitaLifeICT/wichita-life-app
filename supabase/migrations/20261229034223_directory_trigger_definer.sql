-- The places trigger calls helpers in the private schema, which the service role (imports) can't use directly.
-- Run it as its owner, like the other private helpers.
alter function private.places_directory_fields() security definer;
