-- Every synced record, whatever its table, as JSON. `seq` orders changes as the server received them,
-- so devices pull by sequence and never miss a change because of clock differences between devices.
CREATE TABLE records (
  tbl        TEXT    NOT NULL,
  id         TEXT    NOT NULL,
  updated_at INTEGER NOT NULL,
  seq        INTEGER NOT NULL,
  data       TEXT    NOT NULL,
  PRIMARY KEY (tbl, id)
);
CREATE INDEX records_seq ON records (seq);
