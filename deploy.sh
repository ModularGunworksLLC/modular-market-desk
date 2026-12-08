
#!/usr/bin/env bash

set -e

cd /opt/market-desk-v2

npm run build

rm -rf .next/standalone/public .next/standalone/.next/static

cp -r public .next/standalone/public

cp -r .next/static .next/standalone/.next/static

sudo systemctl restart market-desk.service

sudo systemctl status market-desk.service --no-pager -l | head -n 15

