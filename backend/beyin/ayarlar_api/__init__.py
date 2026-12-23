from fastapi import APIRouter

from .disa_aktar import router as disa_aktar_router
from .kurallar import router as kurallar_router
from .maskot import router as maskot_router
from .profil import router as profil_router
from .yedek import router as yedek_router

router = APIRouter()
router.include_router(yedek_router)
router.include_router(disa_aktar_router)
router.include_router(kurallar_router)
router.include_router(maskot_router)
router.include_router(profil_router)
