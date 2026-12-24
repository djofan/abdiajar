CREATE TABLE teacher_tryouts (id text PRIMARY KEY NOT NULL, teacher_id text NOT NULL REFERENCES members(id), class_id text NOT NULL REFERENCES tutoring_classes(id), title text NOT NULL, duration integer NOT NULL, questions_json text NOT NULL, active integer NOT NULL DEFAULT 1, created_at text NOT NULL);
CREATE INDEX teacher_tryouts_class_idx ON teacher_tryouts(class_id,active);
