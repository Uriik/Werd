import os
import subprocess
import re
import stat
from typing import Dict, Any, List
from datetime import datetime
import difflib


def _resolve_path(path: str) -> str:
    """Resolve a path to be within the workspace. Prevents path traversal."""
    from backend.core.config import settings
    workspace = os.path.abspath(settings.workspace_path)
    
    # First attempt: treat as relative or already absolute inside workspace
    abs_path = os.path.abspath(os.path.join(workspace, path))
    
    if os.path.normcase(abs_path).startswith(os.path.normcase(workspace)):
        return abs_path
        
    # If the LLM hallucinated an absolute path outside the workspace (or like /test.txt)
    # Strip drive letters and leading slashes so os.path.join treats it safely
    path_without_drive = os.path.splitdrive(path)[1]
    clean_path = path_without_drive.lstrip("\\/")
    
    return os.path.abspath(os.path.join(workspace, clean_path))


# ─── File Reading Tools ─────────────────────────────────────────────

def view_file(filepath: str) -> str:
    """Reads the content of a file."""
    filepath = _resolve_path(filepath)
    try:
        with open(filepath, 'r', encoding='utf-8') as f:
            return f.read()
    except Exception as e:
        return f"Error reading file: {str(e)}"


def list_dir(dirpath: str) -> str:
    """Lists the contents of a directory with type indicators."""
    dirpath = _resolve_path(dirpath)
    try:
        items = os.listdir(dirpath)
        result = []
        for item in sorted(items):
            full_path = os.path.join(dirpath, item)
            if os.path.isdir(full_path):
                result.append(f"[DIR]  {item}/")
            else:
                size = os.path.getsize(full_path)
                result.append(f"[FILE] {item} ({size} bytes)")
        return "\n".join(result) if result else "(empty directory)"
    except Exception as e:
        return f"Error listing directory: {str(e)}"


def get_file_info(filepath: str) -> str:
    """Returns metadata about a file: size, type, last modified, permissions."""
    filepath = _resolve_path(filepath)
    try:
        st = os.stat(filepath)
        is_dir = os.path.isdir(filepath)
        ext = os.path.splitext(filepath)[1] if not is_dir else "(directory)"
        modified = datetime.fromtimestamp(st.st_mtime).isoformat()
        created = datetime.fromtimestamp(st.st_ctime).isoformat()
        
        info = {
            "path": filepath,
            "exists": True,
            "is_directory": is_dir,
            "extension": ext,
            "size_bytes": st.st_size,
            "last_modified": modified,
            "created": created,
            "readable": os.access(filepath, os.R_OK),
            "writable": os.access(filepath, os.W_OK),
        }
        
        lines = [f"{k}: {v}" for k, v in info.items()]
        return "\n".join(lines)
    except FileNotFoundError:
        return f"File not found: {filepath}"
    except Exception as e:
        return f"Error getting file info: {str(e)}"


def search_in_files(query: str, path: str = ".", file_pattern: str = "*") -> str:
    """
    Searches for a text pattern (regex) across files in a directory recursively.
    Returns matching lines with file paths and line numbers.
    """
    from backend.core.config import settings
    search_path = _resolve_path(path)
    
    if not os.path.isdir(search_path):
        return f"Error: '{search_path}' is not a directory."
    
    results = []
    max_results = 50  # Cap to avoid flooding
    
    try:
        pattern = re.compile(query, re.IGNORECASE)
    except re.error as e:
        return f"Invalid regex pattern: {str(e)}"
    
    ignore_dirs = {'.git', 'node_modules', '__pycache__', '.venv', 'venv', '.werd', 'dist', 'build'}
    
    for root, dirs, files in os.walk(search_path):
        # Skip ignored directories
        dirs[:] = [d for d in dirs if d not in ignore_dirs]
        
        for filename in files:
            # Apply file pattern filter
            if file_pattern != "*":
                import fnmatch
                if not fnmatch.fnmatch(filename, file_pattern):
                    continue
            
            filepath = os.path.join(root, filename)
            rel_path = os.path.relpath(filepath, search_path)
            
            try:
                with open(filepath, 'r', encoding='utf-8', errors='ignore') as f:
                    for line_num, line in enumerate(f, 1):
                        if pattern.search(line):
                            results.append(f"{rel_path}:{line_num}: {line.rstrip()}")
                            if len(results) >= max_results:
                                results.append(f"\n... (capped at {max_results} results)")
                                return "\n".join(results)
            except (PermissionError, OSError):
                continue
    
    if not results:
        return f"No matches found for '{query}' in {search_path}"
    
    return "\n".join(results)


# ─── File Modification Tools ────────────────────────────────────────

def propose_file_edit(filepath: str, content: str) -> Dict[str, Any]:
    """
    Proposes a file edit. 
    Does not save directly. Returns diff summary to be approved by the human in the loop.
    """
    filepath = _resolve_path(filepath).replace("\\", "/")  # Normalize for frontend
    
    original_content = ""
    try:
        with open(filepath, "r", encoding="utf-8") as f:
            original_content = f.read()
    except FileNotFoundError:
        pass

    diff = list(difflib.unified_diff(
        original_content.splitlines(keepends=True),
        content.splitlines(keepends=True),
        fromfile="Original",
        tofile="Proposed",
        n=3
    ))
    
    added = sum(1 for line in diff if line.startswith("+") and not line.startswith("+++"))
    deleted = sum(1 for line in diff if line.startswith("-") and not line.startswith("---"))
    
    return {
        "status": "pending_approval",
        "filepath": filepath,
        "content": content,
        "stats": {
            "lines_added": added,
            "lines_deleted": deleted
        }
    }


def create_directory(dirpath: str) -> str:
    """Creates a directory (and parent directories if needed)."""
    dirpath = _resolve_path(dirpath)
    try:
        os.makedirs(dirpath, exist_ok=True)
        return f"Directory created: {dirpath}"
    except Exception as e:
        return f"Error creating directory: {str(e)}"


def delete_file(filepath: str) -> str:
    """Deletes a file or empty directory from the workspace."""
    filepath = _resolve_path(filepath)
    try:
        if os.path.isdir(filepath):
            os.rmdir(filepath)
            return f"Directory deleted: {filepath}"
        elif os.path.isfile(filepath):
            os.remove(filepath)
            return f"File deleted: {filepath}"
        else:
            return f"Path not found: {filepath}"
    except OSError as e:
        return f"Error deleting: {str(e)}"


def rename_file(old_path: str, new_path: str) -> str:
    """Renames or moves a file/directory within the workspace."""
    old_path = _resolve_path(old_path)
    new_path = _resolve_path(new_path)
    try:
        if not os.path.exists(old_path):
            return f"Source not found: {old_path}"
        if os.path.exists(new_path):
            return f"Destination already exists: {new_path}"
        
        # Ensure destination parent exists
        os.makedirs(os.path.dirname(new_path), exist_ok=True)
        os.rename(old_path, new_path)
        return f"Renamed: {old_path} -> {new_path}"
    except Exception as e:
        return f"Error renaming: {str(e)}"


# ─── Terminal Tool ──────────────────────────────────────────────────

def run_terminal_command(command: str) -> str:
    """
    Runs a terminal command safely and returns its output (stdout/stderr).
    Has a 30 second timeout. The command runs in the workspace directory.
    """
    from backend.core.config import settings
    
    try:
        result = subprocess.run(
            command,
            shell=True,
            capture_output=True,
            text=True,
            timeout=30,
            cwd=settings.workspace_path
        )
        
        output = result.stdout
        if result.stderr:
            output += f"\n[STDERR]\n{result.stderr}"
            
        if not output.strip():
            return "Command executed successfully (No output)."
            
        return output
    except subprocess.TimeoutExpired:
        return "Error: Command timed out after 30 seconds."
    except Exception as e:
        return f"Error executing command: {str(e)}"


# ─── Tool Registry (LLM Schema) ────────────────────────────────────

WERD_TOOLS = [
    {
        "type": "function",
        "function": {
            "name": "view_file",
            "description": "Reads the content of a file from the workspace.",
            "parameters": {
                "type": "object",
                "properties": {
                    "filepath": {
                        "type": "string",
                        "description": "The absolute or relative path to the file."
                    }
                },
                "required": ["filepath"]
            }
        }
    },
    {
        "type": "function",
        "function": {
            "name": "list_dir",
            "description": "Lists all files and folders in a directory with type indicators and sizes.",
            "parameters": {
                "type": "object",
                "properties": {
                    "dirpath": {
                        "type": "string",
                        "description": "The directory path to list. Use '.' for the workspace root."
                    }
                },
                "required": ["dirpath"]
            }
        }
    },
    {
        "type": "function",
        "function": {
            "name": "get_file_info",
            "description": "Returns metadata about a file: size, type, last modified, permissions.",
            "parameters": {
                "type": "object",
                "properties": {
                    "filepath": {
                        "type": "string",
                        "description": "Path to the file to inspect."
                    }
                },
                "required": ["filepath"]
            }
        }
    },
    {
        "type": "function",
        "function": {
            "name": "search_in_files",
            "description": "Searches for a text pattern (regex supported) across files in a directory recursively. Returns matching lines with file paths and line numbers.",
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {
                        "type": "string",
                        "description": "The search pattern (regex supported)."
                    },
                    "path": {
                        "type": "string",
                        "description": "Directory to search in. Defaults to workspace root.",
                        "default": "."
                    },
                    "file_pattern": {
                        "type": "string",
                        "description": "Glob pattern to filter files (e.g. '*.py', '*.tsx'). Defaults to all files.",
                        "default": "*"
                    }
                },
                "required": ["query"]
            }
        }
    },
    {
        "type": "function",
        "function": {
            "name": "propose_file_edit",
            "description": "Proposes creating or editing a file. The human will review the proposed change before it is saved to disk. You must provide the COMPLETE new content of the file.",
            "parameters": {
                "type": "object",
                "properties": {
                    "filepath": {
                        "type": "string",
                        "description": "The file to create or edit (relative or absolute path)."
                    },
                    "content": {
                        "type": "string",
                        "description": "The complete new content of the file."
                    }
                },
                "required": ["filepath", "content"]
            }
        }
    },
    {
        "type": "function",
        "function": {
            "name": "create_directory",
            "description": "Creates a directory (and any parent directories needed).",
            "parameters": {
                "type": "object",
                "properties": {
                    "dirpath": {
                        "type": "string",
                        "description": "The directory path to create."
                    }
                },
                "required": ["dirpath"]
            }
        }
    },
    {
        "type": "function",
        "function": {
            "name": "delete_file",
            "description": "Deletes a file or empty directory from the workspace.",
            "parameters": {
                "type": "object",
                "properties": {
                    "filepath": {
                        "type": "string",
                        "description": "The file or empty directory to delete."
                    }
                },
                "required": ["filepath"]
            }
        }
    },
    {
        "type": "function",
        "function": {
            "name": "rename_file",
            "description": "Renames or moves a file/directory within the workspace.",
            "parameters": {
                "type": "object",
                "properties": {
                    "old_path": {
                        "type": "string",
                        "description": "Current path of the file/directory."
                    },
                    "new_path": {
                        "type": "string",
                        "description": "New path for the file/directory."
                    }
                },
                "required": ["old_path", "new_path"]
            }
        }
    },
    {
        "type": "function",
        "function": {
            "name": "run_terminal_command",
            "description": "Executes a shell command in the workspace directory and returns its output. Has a 30 second timeout. Use for: running scripts, installing dependencies, listing processes, etc.",
            "parameters": {
                "type": "object",
                "properties": {
                    "command": {
                        "type": "string",
                        "description": "The shell command to execute."
                    }
                },
                "required": ["command"]
            }
        }
    }
]

# Maps tool names to their callable functions
WERD_TOOL_CALLABLES = {
    "view_file": view_file,
    "list_dir": list_dir,
    "get_file_info": get_file_info,
    "search_in_files": search_in_files,
    "propose_file_edit": propose_file_edit,
    "create_directory": create_directory,
    "delete_file": delete_file,
    "rename_file": rename_file,
    "run_terminal_command": run_terminal_command,
}
