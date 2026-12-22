"""Ideas inbox (PROPOSAL §3). Thin: the rules live in services.ideas."""

import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, Query, Response, status

from app.api.deps import ClockDep, DbDep
from app.schemas.ideas import (
    IdeaConvert,
    IdeaConvertOut,
    IdeaCreate,
    IdeaOut,
    IdeaUpdate,
)
from app.schemas.tasks import TaskDetailOut
from app.services import ideas as service

router = APIRouter(tags=["ideas"])

NOT_FOUND = {404: {"description": "Not found"}}


@router.get("/ideas", response_model=list[IdeaOut])
def list_ideas(
    db: DbDep,
    space_id: uuid.UUID | None = None,
    inbox: bool = False,
    idea_status: Annotated[
        Literal["open", "archived", "converted"], Query(alias="status")
    ] = "open",
):
    return service.list_ideas(db, space_id=space_id, inbox=inbox, status=idea_status)


@router.post(
    "/ideas",
    response_model=IdeaOut,
    status_code=status.HTTP_201_CREATED,
    responses=NOT_FOUND,
)
def create_idea(body: IdeaCreate, db: DbDep):
    return service.create_idea(db, body.text, body.space_id, body.id)


@router.patch("/ideas/{idea_id}", response_model=IdeaOut, responses=NOT_FOUND)
def update_idea(idea_id: uuid.UUID, body: IdeaUpdate, db: DbDep):
    return service.update_idea(db, idea_id, body.changes())


@router.delete(
    "/ideas/{idea_id}", status_code=status.HTTP_204_NO_CONTENT, responses=NOT_FOUND
)
def delete_idea(idea_id: uuid.UUID, db: DbDep) -> Response:
    service.delete_idea(db, idea_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/ideas/{idea_id}/convert",
    response_model=IdeaConvertOut,
    status_code=status.HTTP_201_CREATED,
    responses=NOT_FOUND | {409: {"description": "Idea already converted"}},
)
def convert_idea(idea_id: uuid.UUID, body: IdeaConvert, db: DbDep, clock: ClockDep):
    idea, task = service.convert_idea(
        db,
        clock,
        idea_id,
        space_id=body.space_id,
        department_id=body.department_id,
        title=body.title,
        task_id=body.id,
    )
    return IdeaConvertOut(
        idea=IdeaOut.model_validate(idea), task=TaskDetailOut.of(task)
    )
