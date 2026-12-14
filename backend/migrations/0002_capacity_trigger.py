from django.db import migrations

SQL = r"""
CREATE FUNCTION check_class_capacity() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  seats integer;
  taken integer;
BEGIN
  IF NEW.status <> 'active' THEN
    RETURN NEW;
  END IF;

  -- Lock the class so two signups cannot take the last seat together
  SELECT capacity INTO seats FROM class_groups
   WHERE id = NEW.class_group_id FOR UPDATE;

  SELECT count(DISTINCT student_id) INTO taken FROM enrollments
   WHERE class_group_id = NEW.class_group_id
     AND status = 'active'
     AND student_id <> NEW.student_id
     AND starts_on <= NEW.ends_on
     AND ends_on >= NEW.starts_on;

  IF taken >= seats THEN
    RAISE EXCEPTION 'Class group % is full', NEW.class_group_id;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER enrollments_capacity
  BEFORE INSERT OR UPDATE ON enrollments
  FOR EACH ROW EXECUTE FUNCTION check_class_capacity();
"""

REVERSE = """
DROP TRIGGER IF EXISTS enrollments_capacity ON enrollments;
DROP FUNCTION IF EXISTS check_class_capacity();
"""


class Migration(migrations.Migration):
    dependencies = [("school", "0001_initial")]
    operations = [migrations.RunSQL(SQL, REVERSE)]
