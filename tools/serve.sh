#!/bin/sh
# serves dist/ on :8131 for the tests (dies between turns: rerun)
cd "$(dirname "$0")/../dist" && (setsid nohup python3 -m http.server 8131 >/dev/null 2>&1 &) ; sleep 1
