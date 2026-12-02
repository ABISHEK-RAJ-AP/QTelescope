import os
from pydantic_settings import BaseSettings, SettingsConfigDict
from dotenv import load_dotenv

def read_env_val(key: str, default: str = "") -> str:
    """Read from .env on disk first (runtime toggles); fall back to process env."""
    try:
        from app.core.env_file import read_env_file

        file_val = read_env_file().get(key)
        if file_val is not None and file_val != "":
            return file_val
    except OSError:
        pass
    if os.path.exists(".env"):
        load_dotenv(".env", override=False)
    return os.getenv(key, default)

class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    PROJECT_NAME: str = "Quantum Telemetry, Monitoring & Resource Management Platform"
    VERSION: str = "1.0.0"
    API_V1_STR: str = "/api/v1"
    SECRET_KEY: str = ""
    
    # Primary database (PostgreSQL). Set sqlite:///./data/qtelescope.db only for lightweight local tests.
    DATABASE_URL: str = "postgresql+psycopg2://postgres:postgrespassword@localhost:5432/quantum_telemetry"

    REDIS_URL: str = ""
    CACHE_ENABLED: bool = True
    
    # Collection Intervals (in seconds)
    INTERVAL_BACKEND_STATUS: int = 120    # 2 mins
    INTERVAL_QUEUE_INFO: int = 60         # 1 min
    INTERVAL_BACKEND_PROPERTIES: int = 600 # 10 mins
    INTERVAL_CALIBRATION: int = 600       # 10 mins
    INTERVAL_CONNECTIVITY: int = 3600     # 1 hour
    INTERVAL_JOB_STATUS: int = 30         # 30 seconds
    
    # Default Thresholds
    T1_CRITICAL_US: float = 40.0
    T1_WARNING_US: float = 70.0
    T2_CRITICAL_US: float = 30.0
    T2_WARNING_US: float = 50.0
    READOUT_ERROR_CRITICAL: float = 0.08
    READOUT_ERROR_WARNING: float = 0.03
    CALIBRATION_STALE_HOURS: float = 24.0
    QUEUE_CRITICAL_JOBS: int = 50

    @property
    def ENABLE_MOCK_DATA(self) -> bool:
        from app.core.env_profile import is_production_profile

        try:
            from app.core.env_file import read_env_file

            file_val = read_env_file().get("ENABLE_MOCK_DATA")
        except OSError:
            file_val = None
        if file_val is not None and str(file_val).strip() != "":
            val = str(file_val).lower().strip()
            return val in ("true", "1", "yes", "t", "on")
        env_val = os.getenv("ENABLE_MOCK_DATA")
        if env_val is not None and str(env_val).strip() != "":
            val = str(env_val).lower().strip()
            return val in ("true", "1", "yes", "t", "on")
        return not is_production_profile()

    @property
    def ADMIN_USERNAME(self) -> str:
        return read_env_val("ADMIN_USERNAME", "admin")

    @property
    def ADMIN_PASSWORD(self) -> str:
        return read_env_val("ADMIN_PASSWORD", "quantum2026")

    @property
    def USER_USERNAME(self) -> str:
        return read_env_val("USER_USERNAME", "user_researcher")

    @property
    def USER_PASSWORD(self) -> str:
        return read_env_val("USER_PASSWORD", "quantum2026")

    @property
    def SUPERADMIN_USERNAME(self) -> str:
        return read_env_val("SUPERADMIN_USERNAME", "superadmin")

    @property
    def SUPERADMIN_PASSWORD(self) -> str:
        return read_env_val("SUPERADMIN_PASSWORD", "quantum2026")

    @property
    def IBM_QUANTUM_TOKEN(self) -> str:
        return read_env_val("IBM_QUANTUM_TOKEN", "")

    @property
    def IBM_QUANTUM_URL(self) -> str:
        return read_env_val("IBM_QUANTUM_URL", "https://auth.quantum-computing.ibm.com/api")

    @property
    def RIGETTI_API_KEY(self) -> str:
        return read_env_val("RIGETTI_API_KEY", "")

    @property
    def IONQ_API_KEY(self) -> str:
        return read_env_val("IONQ_API_KEY", "")

    @property
    def ONPREM_QPU_URL(self) -> str:
        return read_env_val("ONPREM_QPU_URL", "")

    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_USER: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_FROM: str = ""
    SMTP_USE_TLS: bool = True
    PUBLIC_APP_URL: str = ""

settings = Settings()
