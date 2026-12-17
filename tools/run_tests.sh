#!/bin/bash
# 一键回归：UI 交互 + converter 转换质量，headless Chrome 跑合成事件断言。
# 用法：bash tools/run_tests.sh   （CHROME 环境变量可覆盖浏览器路径）
set -u
cd "$(dirname "$0")"

CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
if [ ! -x "$CHROME" ]; then
  echo "Chrome not found at $CHROME (set CHROME=/path/to/chrome)" >&2
  exit 1
fi

fail=0
for t in "harness.html#test" "harness_converter.html"; do
  echo "== $t =="
  out=$("$CHROME" --headless=new --disable-gpu --no-sandbox \
        --virtual-time-budget=4000 --dump-dom "file://$PWD/$t" 2>/dev/null | python3 -c "
import sys, re, html
dom = sys.stdin.read()
m = re.search(r'<title>(.*?)</title>', dom)
print('TITLE:' + (m.group(1) if m else '?'))
m = re.search(r'<div id=\"results\">(.*?)</div>', dom, re.S)
print(html.unescape(m.group(1)) if m else '')
")
  echo "$out"
  echo "$out" | grep -q '^TITLE:ALL PASS$' || fail=1
  echo
done

if [ "$fail" -eq 0 ]; then
  echo "ALL PASS"
else
  echo "SOME FAIL" >&2
  exit 1
fi
