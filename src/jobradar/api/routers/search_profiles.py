from fastapi import APIRouter, status

from jobradar.api.dependencies import DbSession
from jobradar.api.schemas import SearchProfileIn, SearchProfileOut
from jobradar.application.search_profiles import (
    create_profile,
    delete_profile,
    list_profiles,
    replace_profile,
)

router = APIRouter(prefix="/search-profiles", tags=["search profiles"])


@router.get("")
def read_profiles(session: DbSession) -> list[SearchProfileOut]:
    return [SearchProfileOut.model_validate(row) for row in list_profiles(session)]


@router.post("", status_code=status.HTTP_201_CREATED)
def add_profile(session: DbSession, body: SearchProfileIn) -> SearchProfileOut:
    """Store a profile. With `is_default`, the current default stops being it."""
    return SearchProfileOut.model_validate(create_profile(session, body.model_dump()))


@router.put("/{profile_id}")
def put_profile(
    session: DbSession, profile_id: int, body: SearchProfileIn
) -> SearchProfileOut:
    """Replace a whole profile: a field left out goes back to its neutral value.

    409 if it is the default and the body does not keep it as such.
    """
    row = replace_profile(session, profile_id, body.model_dump())
    return SearchProfileOut.model_validate(row)


@router.delete("/{profile_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_profile(session: DbSession, profile_id: int) -> None:
    """Delete a profile. 409 if it is the default."""
    delete_profile(session, profile_id)
