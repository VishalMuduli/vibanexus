from typing import Optional
from pydantic import BaseModel


class ResourceCategoryItem(BaseModel):
    category_id: str
    category_name: str
    slug: str
    description: str
    parent_category: Optional[str] = None
    icon: str
    is_active: bool = True
    display_order: int = 0
