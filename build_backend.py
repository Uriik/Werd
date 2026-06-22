import os
import subprocess
import sys

def build():
    print("Building backend with PyInstaller...")
    # Make sure pyinstaller is installed
    subprocess.check_call([sys.executable, "-m", "pip", "install", "pyinstaller"])
    
    # We use a bunch of hidden imports for typical FastAPI/Langchain apps
    hidden_imports = [
        "uvicorn.logging",
        "uvicorn.loops",
        "uvicorn.loops.auto",
        "uvicorn.protocols",
        "uvicorn.protocols.http",
        "uvicorn.protocols.http.auto",
        "uvicorn.protocols.websockets",
        "uvicorn.protocols.websockets.auto",
        "uvicorn.lifespan",
        "uvicorn.lifespan.on",
        "engineio.async_drivers.asgi",
        "socketio",
        "chromadb",
        "chromadb.telemetry.product.posthog",
        "chromadb.api.rust",
        "chromadb.api.segment",
        "chromadb.db.impl.sqlite",
        "sqlite3",
        "pydantic.deprecated.decorator",
        "langchain",
        "langgraph"
    ]
    
    cmd = [
        "pyinstaller",
        "--name=backend",
        "--onedir",
        "--clean",
        "--noconfirm",
        "--distpath", "backend/dist",
        "--workpath", "backend/build",
        "--collect-all", "chromadb",
        "--collect-all", "langchain",
        "--collect-all", "langgraph",
        "--collect-all", "sentence_transformers"
    ]
    
    for hi in hidden_imports:
        cmd.extend(["--hidden-import", hi])
        
    cmd.append("run_backend.py")
    
    print(f"Running: {' '.join(cmd)}")
    subprocess.check_call(cmd)
    
    print("Backend build finished. The output is in backend/dist/backend")

if __name__ == "__main__":
    build()
