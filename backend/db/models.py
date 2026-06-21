"""
WERD Database Models

Pydantic models for data validation and serialization.
"""

from datetime import datetime
from typing import List, Optional

from pydantic import BaseModel


class SpecKitRule(BaseModel):
    id: str
    text: str


class SpecKitTemplate(BaseModel):
    id: str
    name: str
    task: str
    skills: List[str]
    rules: List[SpecKitRule]
    created_at: datetime
    last_used: Optional[datetime] = None


class SpecKit(BaseModel):
    id: str
    task: str
    skills: List[str]
    rules: List[SpecKitRule]
    template_id: Optional[str] = None
    workflow_id: Optional[str] = None
    created_at: datetime
    updated_at: datetime
    auto_saved: bool = True


class SpecKitCreate(BaseModel):
    task: str
    skills: List[str] = []
    rules: List[str] = []
    template_id: Optional[str] = None


class SpecKitUpdate(BaseModel):
    task: Optional[str] = None
    skills: Optional[List[str]] = None
    rules: Optional[List[str]] = None


class WorkflowCreate(BaseModel):
    spec: str
    task_type: str = "feature"
    target_language: str = "Python"
    max_iterations: int = 1
    spec_kit_id: Optional[str] = None
    conversation_id: Optional[str] = None
    workspace_path: Optional[str] = None


class ModelInfo(BaseModel):
    name: str
    size: int
    modified_at: str
