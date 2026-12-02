"""Local Windows configuration only; payload uses private stdin/stdout pipes."""
import base64
import ctypes
from ctypes import wintypes
import sys


class Blob(ctypes.Structure):
    _fields_ = [("size", wintypes.DWORD), ("data", ctypes.POINTER(ctypes.c_ubyte))]


def main():
    action = sys.argv[1]
    if sys.platform != "win32" or action not in ("protect", "unprotect"):
        raise ValueError("unsupported")
    payload = sys.stdin.buffer.read(20001)
    if not payload or len(payload) > 20000:
        raise ValueError("size")
    data = payload if action == "protect" else base64.b64decode(payload, validate=True)
    source_buffer = (ctypes.c_ubyte * len(data)).from_buffer_copy(data)
    source = Blob(len(data), source_buffer)
    output = Blob()
    crypt32 = ctypes.WinDLL("crypt32", use_last_error=True)
    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel32.LocalFree.argtypes = [ctypes.c_void_p]
    kernel32.LocalFree.restype = ctypes.c_void_p
    try:
        if action == "protect":
            success = crypt32.CryptProtectData(ctypes.byref(source), None, None, None, None, 1, ctypes.byref(output))
        else:
            success = crypt32.CryptUnprotectData(ctypes.byref(source), None, None, None, None, 1, ctypes.byref(output))
        if not success:
            raise RuntimeError("dpapi")
        result = ctypes.string_at(output.data, output.size)
        sys.stdout.buffer.write(base64.b64encode(result) if action == "protect" else result)
    finally:
        ctypes.memset(source_buffer, 0, len(data))
        if output.data:
            ctypes.memset(output.data, 0, output.size)
            kernel32.LocalFree(ctypes.cast(output.data, ctypes.c_void_p))


if __name__ == "__main__":
    try:
        main()
    except Exception:
        sys.stderr.write("Protected INLABS configuration is unavailable.")
        sys.exit(1)
