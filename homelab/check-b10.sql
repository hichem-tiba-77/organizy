-- Rows that break the B10 rules (see the two B10 migrations). All 0 = fine.
SELECT 'events ending before they start', count(*) FROM events WHERE end_time < start_time
UNION ALL
SELECT 'people linked to themselves', count(*) FROM person_family WHERE linked_person_id = person_id
UNION ALL
SELECT 'ideas with a task but not converted', count(*) FROM ideas WHERE converted_task_id IS NOT NULL AND status <> 'converted';
