#!/bin/bash

export HOME=/home/pacs/bzl01/users/api
export PATH=$HOME/bin:/usr/local/bin:/usr/bin:/bin:/usr/local/games:/usr/games
export NVM_DIR=/home/pacs/bzl01/users/api/.nvm
source $NVM_DIR/nvm.sh

cd $HOME/cm-api-build
git stash
git stash drop
git checkout staging
git pull

if [ $? -ne 0 ]; then
  echo "git pull: failed"
  exit 1
fi

# The site config (apps/api/culturemap.js) is not in git. Each checkout keeps its own
# copy, so the live API keeps its config when a deploy fails. Prepare the copy in
# cm-api-build before deploying; the differences to the live config are shown here.
if [ ! -f apps/api/culturemap.js ]; then
  echo "apps/api/culturemap.js not found in cm-api-build (copy ../cm-api-live/apps/api/culturemap.js or apps/api/culturemap.example.js): stopping before the build"
  exit 1
fi
if [ -f ../cm-api-live/apps/api/culturemap.js ]; then
  if diff -q ../cm-api-live/apps/api/culturemap.js apps/api/culturemap.js >/dev/null; then
    echo "site config: same as live"
  else
    echo "site config: differs from live (- live, + this deploy):"
    diff -u ../cm-api-live/apps/api/culturemap.js apps/api/culturemap.js
  fi
fi

nvm use 26

npm ci

if [ $? -eq 0 ]; then
  echo "npi ci: packages updated"
else
  echo "npm ci: failed"
  exit 1
fi

# Prisma no longer reads .env itself: export the database URL for both Prisma commands
# (generate inside build:api, migrate deploy after the build).
if [ -z "$DATABASE_URL" ]; then
  DATABASE_URL="$(node -e 'process.stdout.write(require("dotenv").parse(require("fs").readFileSync(".env")).DATABASE_URL || "")' 2>/dev/null)"
fi
export DATABASE_URL
if [ -z "$DATABASE_URL" ]; then
  echo "DATABASE_URL is not set (environment or .env): stopping before the build"
  exit 1
fi

npm run build:api

if [ $? -eq 0 ]; then
  echo "npm run build:api: build complete"
else
  echo "npm run build:api: failed"
  exit 1 
fi

# Migrate after a successful build: a failed build leaves the database untouched.
# The old code runs against the new schema only until the service is stopped below,
# so migrations must stay backward compatible.
npx prisma migrate deploy --config ./packages/api/prisma.config.ts

if [ $? -eq 0 ]; then
  echo "npx prisma migrate deploy: db migrations applied"
else
  echo "npx prisma migrate deploy: failed"
  exit 1 
fi

cd .. 

echo "stopping service"
monit stop api

sleep 15

if [ ! -d cm-api-live ]; then
  echo "copying cm-api-build to cm-api-live"
  cp -Rp cm-api-build cm-api-live
fi

echo "renaming cm-api-live to cm-api-tmp"
mv cm-api-live cm-api-tmp

echo "renaming cm-api-build to cm-api-live"
mv cm-api-build cm-api-live

echo "starting service"
monit start api

echo "cm-api-tmp to cm-api-build"
mv cm-api-tmp cm-api-build

echo "(re)generating sitemaps"
cd cm-api-live
node packages/api/dist/scripts/generateSitemaps.js
cd ..

echo "done"