"""Pins: a task or a single step pinned to a day.

- A pin has no done column: it is done when its target is (decision 11).
  Checking a pin checks the target, so a step pin can auto-complete its task.
- A recurring template can't be pinned (decision 15).
- Carry-over moves a day's unfinished pins to the next day; recurring
  occurrences are never moved (they are not pins).
"""

import uuid
from datetime import date, timedelta

from sqlalchemy import delete, select
from sqlalchemy.orm import Session, selectinload

from app.core.clock import Clock
from app.models import Pin, Step, Task
from app.services import tasks as task_service
from app.services.errors import ConflictError, InvalidError, NotFoundError
from app.services.ordering import apply_order, next_position
from app.services.replay import already_created, with_id

ALREADY_PINNED = "Already pinned to that day"


def pin_query():
    return (
        select(Pin)
        .options(
            selectinload(Pin.task).selectinload(Task.space),
            selectinload(Pin.task).selectinload(Task.steps),  # PinOut.open_steps
            selectinload(Pin.step).selectinload(Step.task).selectinload(Task.space),
        )
        .execution_options(populate_existing=True)
    )


def pins_on(db: Session, day: date) -> list[Pin]:
    query = pin_query().where(Pin.date == day).order_by(Pin.position, Pin.created_at)
    return list(db.scalars(query))


def is_done(pin: Pin) -> bool:
    if pin.step is not None:
        return pin.step.done
    return pin.task is not None and pin.task.status == "done"


def get_pin(db: Session, pin_id: uuid.UUID) -> Pin:
    pin = db.scalar(pin_query().where(Pin.id == pin_id))
    if pin is None:
        raise NotFoundError("Pin not found")
    return pin


def _same_target_on(db: Session, pin_like: Pin, day: date) -> Pin | None:
    query = select(Pin).where(Pin.date == day)
    if pin_like.task_id is not None:
        query = query.where(Pin.task_id == pin_like.task_id)
    else:
        query = query.where(Pin.step_id == pin_like.step_id)
    return db.scalar(query)


def create_pin(
    db: Session,
    day: date,
    task_id: uuid.UUID | None,
    step_id: uuid.UUID | None,
    row_id: uuid.UUID | None = None,
) -> Pin:
    if already_created(db, Pin, row_id) is not None:
        return get_pin(db, row_id)
    if task_id is not None:
        task = db.get(Task, task_id)
        if task is None:
            raise NotFoundError("Task not found")
        if task.is_recurring:
            raise InvalidError("Recurring tasks appear on their days automatically")
    elif db.get(Step, step_id) is None:
        raise NotFoundError("Step not found")

    pin = Pin(**with_id(row_id), date=day, task_id=task_id, step_id=step_id)
    if _same_target_on(db, pin, day) is not None:
        raise ConflictError(ALREADY_PINNED)
    pin.position = next_position(db, Pin.position, Pin.date == day)
    db.add(pin)
    db.commit()
    return get_pin(db, pin.id)


def update_pin(
    db: Session,
    clock: Clock,
    pin_id: uuid.UUID,
    *,
    done: bool | None = None,
    day: date | None = None,
) -> Pin:
    pin = get_pin(db, pin_id)

    if day is not None and day != pin.date:
        if _same_target_on(db, pin, day) is not None:
            raise ConflictError(ALREADY_PINNED)
        pin.position = next_position(db, Pin.position, Pin.date == day)
        pin.date = day
        db.commit()

    if done is not None and done != is_done(pin):
        if pin.step_id is not None:
            task_service.update_step(db, clock, pin.step_id, {"done": done})
        elif done:
            task_service.complete_task(db, clock, pin.task_id)
        else:
            task_service.reopen_task(db, clock, pin.task_id)
    return get_pin(db, pin_id)


def delete_pin(db: Session, pin_id: uuid.UUID) -> None:
    result = db.execute(delete(Pin).where(Pin.id == pin_id))
    if result.rowcount == 0:
        db.rollback()
        raise NotFoundError("Pin not found")
    db.commit()


def reorder_pins(db: Session, day: date, ids: list[uuid.UUID]) -> list[Pin]:
    apply_order(pins_on(db, day), ids)
    db.commit()
    return pins_on(db, day)


def carry_over(db: Session, from_date: date) -> tuple[int, date, list]:
    """Move the day's unfinished pins to the next day, after its own pins.
    A target already pinned there just loses its old pin (no duplicates).
    Returns the count, the day, and the ids of the pins that moved (for Undo).
    """
    to_date = from_date + timedelta(days=1)
    unfinished = [pin for pin in pins_on(db, from_date) if not is_done(pin)]
    position = next_position(db, Pin.position, Pin.date == to_date)
    moved = []
    for pin in unfinished:
        if _same_target_on(db, pin, to_date) is not None:
            db.delete(pin)
            continue
        moved.append(pin.id)
        pin.date = to_date
        pin.position = position
        position += 1
        db.flush()
    db.commit()
    return len(unfinished), to_date, moved
