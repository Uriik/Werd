import uvicorn
import multiprocessing

if __name__ == "__main__":
    # Needed for PyInstaller and multiprocessing (if used by any lib like ChromaDB)
    multiprocessing.freeze_support()
    
    # Run the socket app on port 8000
    uvicorn.run("backend.api.main:socket_app", host="127.0.0.1", port=8000, reload=False, workers=1)
