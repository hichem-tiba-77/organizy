"""Domain errors raised by services. main.py maps them to HTTP responses, so
services stay free of FastAPI and routers stay free of business rules.
"""


class DomainError(Exception):
    status_code = 400

    def __init__(self, detail: str) -> None:
        super().__init__(detail)
        self.detail = detail


class NotFoundError(DomainError):
    status_code = 404


class ConflictError(DomainError):
    status_code = 409


class PayloadTooLargeError(DomainError):
    status_code = 413


class UnsupportedMediaError(DomainError):
    status_code = 415


class InvalidError(DomainError):
    """A well-formed request that breaks a rule (e.g. a reorder list with ids
    that don't belong there). Same status as Pydantic validation errors.
    """

    status_code = 422
