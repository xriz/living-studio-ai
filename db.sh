#!/bin/sh
# Project-local Postgres on 127.0.0.1:5433. Usage: ./db.sh start|stop
set -e
cd "$(dirname "$0")"
export LC_ALL=C
if [ "$1" = stop ]; then exec pg_ctl -D .data/pg stop; fi
mkdir -p .data.nosync
[ -e .data ] || ln -s .data.nosync .data  # iCloud skips *.nosync
[ -d .data/pg ] || initdb -D .data/pg -U studio -A trust -E UTF8 --locale=C >/dev/null
pg_ctl -D .data/pg status >/dev/null || pg_ctl -D .data/pg -l .data/pg.log -w start \
  -o "-p 5433 -c listen_addresses=127.0.0.1 -c unix_socket_directories=''" >/dev/null
for d in studio studio_test; do
  psql -h 127.0.0.1 -p 5433 -U studio -d postgres -Atc "select 1 from pg_database where datname='$d'" | grep -q 1 \
    || createdb -h 127.0.0.1 -p 5433 -U studio $d
done
echo "Postgres läuft auf 127.0.0.1:5433"
