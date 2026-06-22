import uvicorn
import multiprocessing
import os
from backend.api.main import socket_app

if __name__ == "__main__":
    # Disable ChromaDB telemetry to prevent missing module errors in PyInstaller
    os.environ["ANONYMIZED_TELEMETRY"] = "False"
    
    # Needed for PyInstaller and multiprocessing (if used by any lib like ChromaDB)
    multiprocessing.freeze_support()
    
    # Run the socket app on port 8000
    uvicorn.run(socket_app, host="127.0.0.1", port=8000, reload=False, workers=1)
