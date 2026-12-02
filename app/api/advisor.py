from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.services.placement_advisor import PlacementRequest, advise_placement

router = APIRouter(prefix="/advisor", tags=["Placement advisor"])


@router.post("/placement")
def post_placement_advisor(body: PlacementRequest, db: Session = Depends(get_db)):
    return advise_placement(db, body)