-- Days closed by the server stay editable: a later change reopens them. Closing by hand or a correction makes them final.
ALTER TABLE workdays ADD COLUMN IF NOT EXISTS closed_automatically boolean NOT NULL DEFAULT false;
-- Local day of the last run, so that a day somebody reopened is left alone until the next morning.
ALTER TABLE app_users ADD COLUMN IF NOT EXISTS days_closed_on date;
