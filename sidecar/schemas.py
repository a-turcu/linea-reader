from typing import Literal, Optional
from pydantic import BaseModel, Field


GroupType = Literal["perfect", "passive", "separable", "future"]


class GroupRequest(BaseModel):
    lang: Literal["nl"]
    text: str


class Token(BaseModel):
    text: str
    start: int
    end: int
    groupId: Optional[str] = None


class Group(BaseModel):
    id: str
    type: GroupType
    head: str
    lemma: str
    surface: str


class GroupResponse(BaseModel):
    tokens: list[Token]
    groups: list[Group] = Field(default_factory=list)
