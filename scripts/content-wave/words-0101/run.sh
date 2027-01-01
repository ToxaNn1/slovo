#!/bin/bash
# run.sh <list letter> <target>: the conveyor over one list, resumed after a stop. A STOP file beside it ends it.
K=$(cd "$(dirname "$0")" && pwd); cd "$K/../../../tools/content"
for i in $(seq 1 12); do
  npx tsx --disable-warning=ExperimentalWarning "$K/wave.mts" "$1" "$2" 30 >> "$K/wave-$1.log" 2>&1 && exit 0
  tail -3 "$K/wave-$1.log" | grep -q 'no-candidates' && exit 0
  tail -3 "$K/wave-$1.log" | grep -qE '"unauthorized"|SyntaxError|TypeError|ERR_MODULE' && exit 1
  [ -f "$K/STOP" ] && exit 1
  sleep 300
done
exit 1
