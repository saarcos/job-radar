#!/bin/sh
# Runs a plan and says whether it passed: run.sh races [more JMeter options]
#
# JMeter ends with 0 although assertions fail, so the failures are read from its
# results. Column 8 is whether the sample passed, and 9 why it did not: between
# quotes if it has a comma, which cuts it in two.
set -eu

plan=$1
shift
results="reports/$plan.jtl"
mkdir -p reports

# -n: no window. -f: replace the results of the run before. -e -o: leave a page
# with charts too.
jmeter -n -f -t "plans/$plan.jmx" -l "$results" -j "reports/$plan.log" \
    -e -o "reports/$plan" \
    -Jhost="${TARGET_HOST:-api}" -Jport="${TARGET_PORT:-8000}" "$@"

awk -F, '
    NR > 1 && $8 == "false" {
        failed++
        why = $9 ~ /^"/ ? substr($9, 2) "," $10 : $9
        sub(/"$/, "", why)
        print "FAILED  " $3 "  (" $4 ")  " why
    }
    END { print NR - 1 " requests, " failed + 0 " failed"; exit failed > 0 }
' "$results"
