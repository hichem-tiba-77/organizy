"""Spaces and departments (PROPOSAL §3). Thin: the rules live in services.spaces."""

import uuid

from fastapi import APIRouter, Response, status

from app.api.deps import ClockDep, DbDep
from app.schemas.common import OrderIn
from app.schemas.spaces import (
    DepartmentCreate,
    DepartmentOut,
    DepartmentUpdate,
    SpaceCreate,
    SpaceDeletePreview,
    SpaceOut,
    SpaceUpdate,
)
from app.services import spaces as service

router = APIRouter(tags=["spaces"])

NOT_FOUND = {404: {"description": "Not found"}}
CONFLICT = {409: {"description": "Name already used"}}


# --- Spaces ------------------------------------------------------------------


@router.get("/spaces", response_model=list[SpaceOut])
def list_spaces(db: DbDep, include_archived: bool = False):
    return service.list_spaces(db, include_archived)


@router.post(
    "/spaces",
    response_model=SpaceOut,
    status_code=status.HTTP_201_CREATED,
    responses=CONFLICT,
)
def create_space(body: SpaceCreate, db: DbDep):
    return service.create_space(
        db, name=body.name, color=body.color, icon=body.icon, row_id=body.id
    )


@router.put("/spaces/order", response_model=list[SpaceOut])
def reorder_spaces(body: OrderIn, db: DbDep):
    return service.reorder_spaces(db, body.ids)


@router.get("/spaces/{space_id}", response_model=SpaceOut, responses=NOT_FOUND)
def get_space(space_id: uuid.UUID, db: DbDep):
    return service.get_space(db, space_id)


@router.patch(
    "/spaces/{space_id}", response_model=SpaceOut, responses=NOT_FOUND | CONFLICT
)
def update_space(space_id: uuid.UUID, body: SpaceUpdate, db: DbDep):
    return service.update_space(db, space_id, body.changes())


@router.post("/spaces/{space_id}/archive", response_model=SpaceOut, responses=NOT_FOUND)
def archive_space(space_id: uuid.UUID, db: DbDep, clock: ClockDep):
    return service.archive_space(db, clock, space_id)


@router.post(
    "/spaces/{space_id}/unarchive", response_model=SpaceOut, responses=NOT_FOUND
)
def unarchive_space(space_id: uuid.UUID, db: DbDep):
    return service.unarchive_space(db, space_id)


@router.get(
    "/spaces/{space_id}/delete-preview",
    response_model=SpaceDeletePreview,
    responses=NOT_FOUND,
)
def delete_preview(space_id: uuid.UUID, db: DbDep):
    return service.delete_preview(db, space_id)


@router.delete(
    "/spaces/{space_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    responses=NOT_FOUND,
)
def delete_space(space_id: uuid.UUID, db: DbDep) -> Response:
    service.delete_space(db, space_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# --- Departments -------------------------------------------------------------


@router.post(
    "/spaces/{space_id}/departments",
    response_model=DepartmentOut,
    status_code=status.HTTP_201_CREATED,
    responses=NOT_FOUND | CONFLICT,
)
def create_department(space_id: uuid.UUID, body: DepartmentCreate, db: DbDep):
    return service.create_department(db, space_id, name=body.name, row_id=body.id)


@router.put(
    "/spaces/{space_id}/departments/order",
    response_model=list[DepartmentOut],
    responses=NOT_FOUND,
)
def reorder_departments(space_id: uuid.UUID, body: OrderIn, db: DbDep):
    return service.reorder_departments(db, space_id, body.ids)


@router.patch(
    "/departments/{department_id}",
    response_model=DepartmentOut,
    responses=NOT_FOUND | CONFLICT,
)
def update_department(department_id: uuid.UUID, body: DepartmentUpdate, db: DbDep):
    return service.update_department(db, department_id, body.changes())


@router.delete(
    "/departments/{department_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    responses=NOT_FOUND,
)
def delete_department(department_id: uuid.UUID, db: DbDep) -> Response:
    service.delete_department(db, department_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
