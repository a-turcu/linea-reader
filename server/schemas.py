from typing import Literal, Optional
from pydantic import BaseModel, Field


GroupType = Literal["perfect", "progressive", "passive", "separable", "future", "modal", "reflexive"]


class GroupRequest(BaseModel):
    lang: Literal["nl", "de", "es", "fr", "it"]
    text: str


class Token(BaseModel):
    text: str
    start: int
    end: int
    groupId: Optional[str] = None
    pos: Optional[str] = None
    lemma: Optional[str] = None
    verb_form: Optional[str] = None
    tense: Optional[str] = None


class Group(BaseModel):
    id: str
    type: GroupType
    head: str
    lemma: str
    surface: str
    tense: Optional[str] = None
    modal: Optional[str] = None
    reflexive: Optional[bool] = None


class GroupResponse(BaseModel):
    tokens: list[Token]
    groups: list[Group] = Field(default_factory=list)


class GroupBatchRequest(BaseModel):
    lang: Literal["nl", "de", "es", "fr", "it"]
    texts: list[str]


class GroupBatchResponse(BaseModel):
    results: list[GroupResponse]
