"""MCP India Stack: offline lookups and sums that are useful to a family.

It runs as its own process (see run.sh) and never sees our keys. We only offer Pal the tools below. The identity
checkers (Aadhaar, PAN, passport and so on) are left out on purpose: Pal should never ask for those numbers aloud.
https://github.com/rehan1020/MCP-India-Stack
"""

import asyncio
import logging
from urllib.parse import urlparse

from livekit.agents import mcp

from . import config

log = logging.getLogger("pal.india")
ALLOWED = [
    "lookup_pincode",
    "lookup_ifsc",
    "lookup_bbps_biller",
    "calculate_emi",
    "calculate_fd_maturity",
    "calculate_rd_maturity",
    "calculate_ppf_maturity",
]


async def servers() -> list[mcp.MCPServer]:
    """The server if it is running. Pal still works without it."""
    at = urlparse(config.INDIA_STACK_URL)
    try:
        _, writer = await asyncio.wait_for(asyncio.open_connection(at.hostname, at.port), 0.5)
        writer.close()
    except (OSError, TimeoutError):
        log.warning("MCP India Stack is not running at %s, so its lookups are off", config.INDIA_STACK_URL)
        return []
    return [mcp.MCPServerHTTP(config.INDIA_STACK_URL, allowed_tools=ALLOWED, client_session_timeout_seconds=8)]
